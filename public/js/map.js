import { EDGE_KINDS } from "/shared/edge-kinds.js";
import { frenchShare } from "/shared/format.js";
import {
  STROKES,
  SWATCHES,
  bendsOf,
  curveOf,
  edgeKey,
  sourcesOf,
  strokeOf,
  swatchOf,
} from "/shared/map.js";
import { getJson } from "./api.js";
import { h, show, svg } from "./dom.js";
import { edgePanel, nodePanel, sentenceOf } from "./panel.js";

/**
 * The map, full screen (docs/DESIGN.md § The map): the whole graph from
 * `/api/map` (docs/API.md), drawn where the server laid it out, so a node is
 * always in the same place. A click on a node or an edge asks for its
 * detail and opens the panel; a site chosen lights the edges one of whose
 * sources is on it. The view pans and zooms with the mouse, the wheel, one
 * finger or two, and three buttons.
 */

/** How far the view zooms out and in, relative to the frame of the whole map. */
const ZOOM = Object.freeze({ min: 0.5, max: 40, step: 1.5 });

/**
 * The zoom, in screen pixels per unit of the layout, from which the labels of
 * nodes other than fortunes and the shares show. A stopgap until the
 * semantic zoom (P13b) decides what shows.
 */
const CLOSE = 1.2;

/** How far a press moves, in pixels, before it pans instead of clicking. */
const DRAG = 6;

/** The gap kept around the map when the view frames it, in pixels. */
const MARGIN = 40;

/**
 * Opens the map.
 *
 * @param {object} elements
 * @param {HTMLElement} elements.frame Where the map is drawn.
 * @param {HTMLElement} elements.panel The panel, hidden until a click.
 * @param {HTMLElement} elements.legend The legend's body.
 * @param {HTMLSelectElement} elements.sites The source filter.
 */
export async function showMap({ frame, panel, legend, sites }) {
  show(frame, h("p", { class: "notice" }, "On déplie la carte…"));
  const { status, body } = await getJson("/api/map");
  if (status !== 200) {
    show(
      frame,
      h(
        "p",
        { class: "notice" },
        status === 503
          ? "La carte est vide : la base n'a pas encore été remplie."
          : "La carte ne répond pas. Réessayez dans un instant.",
      ),
    );
    return;
  }

  /** @type {Map<string, import("/shared/map.js").MapNode>} */
  const nodes = new Map(body.nodes.map((node) => [node.ref, node]));
  /** @type {Map<string, import("/shared/map.js").MapEdge>} */
  const edges = new Map(body.edges.map((edge) => [edgeKey(edge), edge]));
  /** @type {Map<string, import("/shared/map.js").MapEdge[]>} */
  const touching = new Map([...nodes.keys()].map((ref) => [ref, []]));
  for (const edge of edges.values()) {
    touching.get(edge.from).push(edge);
    touching.get(edge.to).push(edge);
  }
  /** Details already asked for, by `node:<ref>` or `edge:<key>`. */
  const details = new Map();
  /** The view: a translation in pixels, then a zoom. */
  const view = { x: 0, y: 0, k: 1 };
  /** The zoom that frames the whole map; ZOOM is relative to it. */
  let framed = 1;
  /** What the panel shows. */
  let selected = /** @type {{ node?: string, edge?: string }} */ ({});
  /** The site lit, or "". */
  let site = "";

  /** @type {Map<string, SVGElement>} */
  const nodeViews = new Map();
  /** @type {Map<string, { g: SVGElement, share: SVGElement | null }>} */
  const edgeViews = new Map();

  const world = svg("g", {});
  const canvas = svg(
    "svg",
    {
      class: "map",
      role: "group",
      "aria-label":
        "La carte des fortunes et de ce qu'elles détiennent : cliquez un nœud ou un trait pour ouvrir sa fiche",
    },
    svg(
      "defs",
      {},
      svg(
        "marker",
        {
          id: "arrow",
          viewBox: "0 0 10 10",
          refX: 9,
          refY: 5,
          markerWidth: 6,
          markerHeight: 6,
          orient: "auto-start-reverse",
        },
        svg("path", { d: "M0,0 L10,5 L0,10 z", class: "arrow" }),
      ),
    ),
    world,
  );

  const bends = bendsOf(edges.values());
  const shares = svg("g", {});
  world.append(
    svg(
      "g",
      {},
      [...edges].map(([key, edge]) => {
        const drawn = edgeView(edge, bends.get(key));
        edgeViews.set(key, drawn);
        if (drawn.share) shares.append(drawn.share);
        return drawn.g;
      }),
    ),
    shares,
    // Fortunes last, so they are drawn over what they hold.
    svg(
      "g",
      {},
      [...nodes.values()].reverse().map((node) => {
        const g = nodeView(node);
        nodeViews.set(node.ref, g);
        return g;
      }),
    ),
  );

  const zoomButton = (text, label, onclick) =>
    h("button", { type: "button", "aria-label": label, onclick }, text);
  show(
    frame,
    canvas,
    h(
      "div",
      { class: "zoom" },
      zoomButton("+", "Zoomer", () => zoomCentre(ZOOM.step)),
      zoomButton("−", "Dézoomer", () => zoomCentre(1 / ZOOM.step)),
      zoomButton("⤢", "Voir toute la carte", fit),
    ),
  );
  show(legend, ...legendView());

  const offered = sourcesOf(edges.values());
  sites.replaceChildren(
    h("option", { value: "" }, "toutes"),
    offered.map(({ site: name, count }) =>
      h(
        "option",
        { value: name },
        `${name} (${count} fait${count > 1 ? "s" : ""})`,
      ),
    ),
  );
  sites.addEventListener("change", () => light(sites.value));
  sites.closest("label")?.removeAttribute("hidden");

  // Panning, pinching and the wheel, with the mouse and the finger.
  /** @type {Map<number, { x: number, y: number }>} */
  const pointers = new Map();
  let travelled = 0;
  canvas.addEventListener("pointerdown", (event) => {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) travelled = 0;
  });
  window.addEventListener("pointermove", (event) => {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    const now = { x: event.clientX, y: event.clientY };
    if (pointers.size === 1) {
      view.x += now.x - before.x;
      view.y += now.y - before.y;
      travelled += Math.hypot(now.x - before.x, now.y - before.y);
    } else {
      const other = [...pointers].find(([id]) => id !== event.pointerId)[1];
      const spread =
        Math.hypot(now.x - other.x, now.y - other.y) /
        (Math.hypot(before.x - other.x, before.y - other.y) || 1);
      const middle = local((now.x + other.x) / 2, (now.y + other.y) / 2);
      view.x += (now.x - before.x) / 2;
      view.y += (now.y - before.y) / 2;
      zoomAt(middle.x, middle.y, spread);
      travelled = Infinity;
    }
    pointers.set(event.pointerId, now);
    paintView();
  });
  const release = (event) => pointers.delete(event.pointerId);
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
  // A press that panned is not a click on what it started on.
  canvas.addEventListener(
    "click",
    (event) => {
      if (travelled > DRAG) event.stopPropagation();
    },
    true,
  );
  canvas.addEventListener("click", (event) => {
    if (event.target === canvas) select({});
  });
  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const at = local(event.clientX, event.clientY);
      zoomAt(at.x, at.y, Math.exp(-event.deltaY * 0.0015));
      paintView();
    },
    { passive: false },
  );
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) select({});
  });
  window.addEventListener("resize", () => paintView());

  fit();

  /**
   * A node as drawn: a disc painted with its swatch, its name under it.
   *
   * @param {import("/shared/map.js").MapNode} node
   */
  function nodeView(node) {
    const g = svg(
      "g",
      {
        class: `node swatch-${swatchOf(node)}${node.fortune ? " is-fortune" : ""}`,
        transform: `translate(${node.x} ${node.y})`,
        tabindex: 0,
        role: "button",
        "aria-label": node.label,
      },
      svg("circle", { r: node.r }),
      svg(
        "text",
        {
          class: `node-label${node.fortune ? "" : " minor"}`,
          y: node.r,
          dy: "1.1em",
        },
        node.label,
      ),
    );
    activate(g, { node: node.ref });
    return g;
  }

  /**
   * An edge as drawn: its curve, styled by what it means, an arrow when it
   * has a direction, its share when it has one, and a wider invisible curve
   * to catch the finger.
   *
   * @param {import("/shared/map.js").MapEdge} edge
   * @param {number} bend
   */
  function edgeView(edge, bend) {
    const curve = curveOf(nodes.get(edge.from), nodes.get(edge.to), bend);
    const directed = !EDGE_KINDS[edge.kind]?.symmetric;
    const share =
      edge.share_pct != null
        ? svg(
            "text",
            { class: "edge-share minor", x: curve.mid.x, y: curve.mid.y },
            frenchShare(edge.share_pct),
          )
        : null;
    const context = panelContext();
    const g = svg(
      "g",
      {
        class: "edge",
        tabindex: 0,
        role: "button",
        "aria-label": sentenceOf(edge, context),
      },
      svg("path", {
        class: `edge-line stroke-${strokeOf(edge)}`,
        d: curve.d,
        "marker-end": directed ? "url(#arrow)" : null,
      }),
      svg("path", { class: "edge-hit", d: curve.d }),
    );
    activate(g, { edge: edgeKey(edge) });
    return { g, share };
  }

  /**
   * Makes an element open an item in the panel, by a click or a key.
   *
   * @param {SVGElement} element
   * @param {{ node?: string, edge?: string }} item
   */
  function activate(element, item) {
    element.addEventListener("click", () => select(item));
    element.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        select(item);
      }
    });
  }

  /** The legend: what a disc's colour and a line's style mean. */
  function legendView() {
    return [
      h(
        "ul",
        {},
        Object.entries(SWATCHES).map(([code, { label }]) =>
          h(
            "li",
            {},
            svg(
              "svg",
              {
                class: `legend-disc swatch-${code}`,
                viewBox: "0 0 32 12",
                "aria-hidden": "true",
              },
              svg("circle", { cx: 16, cy: 6, r: code === "waypoint" ? 3 : 5 }),
            ),
            label,
          ),
        ),
      ),
      h(
        "ul",
        {},
        Object.entries(STROKES).map(([stroke, { label }]) =>
          h(
            "li",
            {},
            svg(
              "svg",
              {
                class: "legend-line",
                viewBox: "0 0 32 12",
                "aria-hidden": "true",
              },
              svg("path", {
                d: "M2 6 L26 6",
                class: `edge-line stroke-${stroke}`,
                "marker-end": stroke === "family" ? null : "url(#arrow)",
              }),
            ),
            label,
          ),
        ),
      ),
      h(
        "p",
        { class: "note" },
        "La flèche pointe vers ce qui est détenu ; le pourcentage, quand il est sourcé, est la part détenue.",
      ),
    ];
  }

  function paintView() {
    world.setAttribute(
      "transform",
      `translate(${view.x} ${view.y}) scale(${view.k})`,
    );
    canvas.style.setProperty("--k", String(view.k));
    canvas.classList.toggle("far", view.k < CLOSE);
  }

  /** A point of the page as a point of the canvas, in pixels. */
  function local(clientX, clientY) {
    const box = canvas.getBoundingClientRect();
    return { x: clientX - box.left, y: clientY - box.top };
  }

  /** Zooms by a factor, keeping the canvas point (x, y) where it is. */
  function zoomAt(x, y, factor) {
    const k = Math.min(
      Math.max(view.k * factor, ZOOM.min * framed),
      ZOOM.max * framed,
    );
    view.x = x - ((x - view.x) * k) / view.k;
    view.y = y - ((y - view.y) * k) / view.k;
    view.k = k;
  }

  function zoomCentre(factor) {
    const box = canvas.getBoundingClientRect();
    zoomAt(box.width / 2, box.height / 2, factor);
    paintView();
  }

  /** Frames the whole map in the canvas, under the bar on top. */
  function fit() {
    const all = [...nodes.values()];
    if (all.length === 0) return;
    const box = canvas.getBoundingClientRect();
    const top =
      /** @type {HTMLElement | null} */ (document.querySelector(".topbar"))
        ?.offsetHeight ?? 0;
    const left = Math.min(...all.map((n) => n.x - n.r));
    const right = Math.max(...all.map((n) => n.x + n.r));
    const high = Math.min(...all.map((n) => n.y - n.r));
    const low = Math.max(...all.map((n) => n.y + n.r));
    framed = Math.min(
      (box.width - 2 * MARGIN) / (right - left || 1),
      (box.height - top - 2 * MARGIN) / (low - high || 1),
    );
    view.k = framed;
    view.x = box.width / 2 - ((left + right) / 2) * view.k;
    view.y = top + (box.height - top) / 2 - ((high + low) / 2) * view.k;
    paintView();
  }

  /**
   * Lights the edges a site establishes, and the nodes they join; the rest
   * dims. "" lights everything.
   *
   * @param {string} chosen A site, as `sourceSite` names it.
   */
  function light(chosen) {
    site = chosen;
    sites.value = site;
    canvas.classList.toggle("filtering", site !== "");
    const lit = new Set();
    for (const [key, { g, share }] of edgeViews) {
      const on = site !== "" && edges.get(key).sites.includes(site);
      g.classList.toggle("lit", on);
      share?.classList.toggle("lit", on);
      if (on) lit.add(edges.get(key).from).add(edges.get(key).to);
    }
    for (const [ref, g] of nodeViews) g.classList.toggle("lit", lit.has(ref));
    if (selected.edge) select(selected);
  }

  /** What the panel's content needs of the map. */
  function panelContext() {
    return {
      node: (ref) => nodes.get(ref),
      edgesOf: (ref) => touching.get(ref) ?? [],
      select,
      site,
      light,
    };
  }

  /**
   * Shows a node or an edge in the panel, and marks it; `{}` closes it. The
   * detail is asked for once.
   *
   * @param {{ node?: string, edge?: string }} item
   */
  async function select(item) {
    selected = item;
    for (const [ref, g] of nodeViews) {
      g.classList.toggle("selected", ref === item.node);
    }
    const near = new Set((touching.get(item.node) ?? []).map(edgeKey));
    for (const [key, { g }] of edgeViews) {
      g.classList.toggle("selected", key === item.edge);
      g.classList.toggle("touching", near.has(key));
    }
    if (!item.node && !item.edge) {
      panel.hidden = true;
      return;
    }
    const id = item.node ? `node:${item.node}` : `edge:${item.edge}`;
    panel.hidden = false;
    if (!details.has(id)) {
      show(panel, closeButton(), h("p", { class: "note" }, "On cherche…"));
      const edge = item.edge && edges.get(item.edge);
      const answer = await getJson(
        item.node
          ? `/api/map/node?ref=${encodeURIComponent(item.node)}`
          : `/api/map/edge?${new URLSearchParams({ from: edge.from, to: edge.to, kind: edge.kind })}`,
      );
      if (selected !== item) return;
      if (answer.status !== 200) {
        show(
          panel,
          closeButton(),
          h("p", {}, "Cette fiche ne répond pas. Réessayez dans un instant."),
        );
        return;
      }
      details.set(id, answer.body);
    }
    const detail = details.get(id);
    show(
      panel,
      closeButton(),
      h(
        "div",
        {},
        item.node
          ? nodePanel(detail, panelContext())
          : edgePanel(detail, panelContext()),
      ),
    );
    panel.scrollTop = 0;
  }

  function closeButton() {
    return h(
      "button",
      {
        type: "button",
        class: "quiet panel-close",
        "aria-label": "Fermer",
        onclick: () => select({}),
      },
      "×",
    );
  }
}
