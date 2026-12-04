import { CATEGORIES } from "/shared/categories.js";
import {
  STROKES,
  edgeKey,
  radiusOf,
  sitesOf,
  sourcesOf,
  strokeOf,
  visibleGraph,
} from "/shared/constellation.js";
import { EDGE_KINDS } from "/shared/edge-kinds.js";
import { createLayout } from "/shared/forces.js";
import {
  frenchAmount,
  frenchDate,
  frenchShare,
  wikidataUrl,
} from "/shared/format.js";
import { getJson } from "./api.js";
import {
  citeView,
  creditView,
  h,
  outLink,
  show,
  sourcesView,
  svg,
} from "./dom.js";

/**
 * « Les coulisses »: the fortunes as a constellation, each unfolding at a
 * click into what it holds, every edge and its source a click away
 * (management/design-donnees.md § « Mode exploration »). The graph comes
 * from `/api/constellation` (docs/API.md), what is on screen from
 * `src/shared/constellation.js`, the layout from `src/shared/forces.js`.
 */

/** How far the view zooms out and in. */
const ZOOM = Object.freeze({ min: 0.15, max: 4, step: 1.4 });

/** How far a press moves, in pixels, before it pans instead of clicking. */
const DRAG = 6;

/** Ticks run before the first frame, so the map does not open in a burst. */
const WARMUP = 150;

/** The gap kept around the graph when the view frames it, in pixels. */
const MARGIN = 40;

/**
 * Opens « Les coulisses ».
 *
 * @param {HTMLElement} stage
 * @param {object} options
 * @param {{ fortune: string, possession?: string } | null} [options.focus]
 *   A fortune to unfold at once, and the node to show in it (from the end
 *   of a game).
 * @param {() => void} options.onBack
 */
export async function showBackstage(stage, { focus = null, onBack }) {
  show(stage, h("p", { class: "panel loading" }, "On ouvre les coulisses…"));
  const { status, body } = await getJson("/api/constellation");
  if (status !== 200) {
    show(
      stage,
      h(
        "div",
        { class: "panel" },
        h(
          "p",
          {},
          status === 503
            ? "Les coulisses sont vides : la base n'a pas encore été remplie."
            : "Les coulisses ne répondent pas. Réessayez dans un instant.",
        ),
        h(
          "button",
          { type: "button", class: "cta", onclick: onBack },
          "Retour",
        ),
      ),
    );
    return;
  }

  /** @type {import("/shared/constellation.js").MapNode[]} */
  const overview = body.nodes;
  const radius = radiusOf(overview);
  /** The constellations the player unfolded, by fortune. */
  const unfolded = new Map();
  /** Constellations already asked for, to unfold again without asking. */
  const fetched = new Map();
  /** The source whose edges are lit, or "" for none. */
  let site = "";
  /** What the panel shows: a node's ref or an edge's key. */
  let selected = /** @type {{ node?: string, edge?: string }} */ ({});
  /** The view: a translation in pixels, then a zoom. */
  const view = { x: 0, y: 0, k: 1 };
  const layout = createLayout();
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let frame = 0;
  let closed = false;
  let graph = visibleGraph(overview, []);

  /** @type {Map<string, SVGElement>} */
  const nodeViews = new Map();
  /** @type {Map<string, { edge: any, g: SVGElement, line: SVGElement,
   *   hit: SVGElement, share: SVGElement | null }>} */
  const edgeViews = new Map();

  const edgeLayer = svg("g", { class: "edges" });
  const nodeLayer = svg("g", { class: "nodes" });
  const world = svg("g", {}, edgeLayer, nodeLayer);
  const canvas = svg(
    "svg",
    {
      class: "map",
      role: "group",
      "aria-label":
        "La constellation des fortunes : cliquez une fortune pour la déplier",
    },
    svg(
      "defs",
      {},
      Object.keys(STROKES).map((stroke) =>
        svg(
          "marker",
          {
            id: `arrow-${stroke}`,
            viewBox: "0 0 10 10",
            refX: 9,
            refY: 5,
            markerWidth: 7,
            markerHeight: 7,
            orient: "auto-start-reverse",
          },
          svg("path", { d: "M0,0 L10,5 L0,10 z", class: `arrow-${stroke}` }),
        ),
      ),
    ),
    world,
  );
  const sources = h("select", {
    "aria-label": "Allumer les faits établis par une source",
    onchange: (event) => light(event.currentTarget.value),
  });
  const panel = h("aside", { class: "map-panel panel", hidden: true });
  const legend = h(
    "ul",
    { class: "legend" },
    Object.entries(STROKES).map(([stroke, { label }]) =>
      h(
        "li",
        {},
        svg(
          "svg",
          { class: "legend-line", viewBox: "0 0 40 10", "aria-hidden": "true" },
          svg("line", {
            x1: 2,
            y1: 5,
            x2: 38,
            y2: 5,
            class: `edge-line stroke-${stroke}`,
          }),
        ),
        label,
      ),
    ),
  );

  const zoomButton = (text, label, onclick) =>
    h(
      "button",
      { type: "button", class: "quiet", "aria-label": label, onclick },
      text,
    );
  show(
    stage,
    h(
      "section",
      { class: "backstage" },
      h(
        "header",
        { class: "backstage-head" },
        h("h2", {}, "Les coulisses"),
        h(
          "button",
          { type: "button", class: "quiet", onclick: leave },
          "Retour",
        ),
        h(
          "p",
          { class: "note" },
          "Qui détient quoi, lien par lien. Une fortune se déplie d'un clic ; un trait ouvre sa source.",
        ),
      ),
      h(
        "div",
        { class: "map-tools" },
        h("label", { class: "source-filter" }, "Source : ", sources),
        legend,
      ),
      h(
        "div",
        { class: "map-frame panel" },
        canvas,
        h(
          "div",
          { class: "map-zoom" },
          zoomButton("+", "Zoomer", () => zoomCentre(ZOOM.step)),
          zoomButton("−", "Dézoomer", () => zoomCentre(1 / ZOOM.step)),
          zoomButton("⤢", "Recadrer", fit),
        ),
      ),
      panel,
    ),
  );

  // Panning, pinching and the wheel, with the mouse and the finger.
  /** @type {Map<number, { x: number, y: number }>} */
  const pointers = new Map();
  let travelled = 0;
  canvas.addEventListener("pointerdown", (event) => {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) travelled = 0;
  });
  const onMove = (event) => {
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
  };
  const onUp = (event) => pointers.delete(event.pointerId);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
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

  sync({ animate: false });
  layout.settle(WARMUP);
  fit();
  run();

  if (focus) {
    await toggle(focus.fortune);
    if (closed) return;
    const ref =
      focus.possession && graph.nodes.has(focus.possession)
        ? focus.possession
        : focus.fortune;
    nodeViews.get(ref)?.classList.add("focus");
    select({ node: ref });
  }

  /** Leaves the screen: stops the animation and the listeners. */
  function leave() {
    closed = true;
    cancelAnimationFrame(frame);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    onBack();
  }

  /**
   * Brings the screen in step with what is unfolded: the layout's graph,
   * the elements drawn, the sources offered, the panel.
   *
   * @param {{ animate?: boolean }} [options]
   */
  function sync({ animate = true } = {}) {
    graph = visibleGraph(overview, unfolded.values());
    layout.set(
      [...graph.nodes.values()].map((node) => ({
        id: node.ref,
        r: radius(node),
      })),
      [...graph.edges.values()].map((edge) => ({
        source: edge.from,
        target: edge.to,
        length: STROKES[strokeOf(edge)].length,
      })),
    );

    for (const [ref, g] of nodeViews) {
      if (!graph.nodes.has(ref)) {
        g.remove();
        nodeViews.delete(ref);
      }
    }
    for (const [key, { g }] of edgeViews) {
      if (!graph.edges.has(key)) {
        g.remove();
        edgeViews.delete(key);
      }
    }
    for (const [key, edge] of graph.edges) {
      if (!edgeViews.has(key)) {
        const drawn = edgeView(edge);
        edgeViews.set(key, drawn);
        edgeLayer.append(drawn.g);
      }
    }
    for (const node of graph.nodes.values()) {
      if (!nodeViews.has(node.ref)) {
        const g = nodeView(node);
        nodeViews.set(node.ref, g);
        nodeLayer.append(g);
      }
      nodeViews
        .get(node.ref)
        .classList.toggle("unfolded", unfolded.has(node.ref));
    }

    const offered = sourcesOf(graph.edges.values());
    if (!offered.some((s) => s.site === site)) site = "";
    sources.replaceChildren(
      h("option", { value: "" }, "toutes"),
      offered.map(({ site: name, count }) =>
        h(
          "option",
          { value: name, selected: name === site },
          `${name} (${count} fait${count > 1 ? "s" : ""})`,
        ),
      ),
    );
    sources.disabled = offered.length === 0;
    light(site);

    if (
      (selected.node && !graph.nodes.has(selected.node)) ||
      (selected.edge && !graph.edges.has(selected.edge))
    ) {
      select({});
    } else select(selected, { scroll: false });
    if (animate) run();
  }

  /** Animates the layout until it rests; at once without motion. */
  function run() {
    cancelAnimationFrame(frame);
    if (still) {
      layout.settle();
      draw();
      return;
    }
    const step = () => {
      const moving = layout.tick();
      draw();
      if (moving && !closed) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  /** Puts every element where the layout has it. */
  function draw() {
    for (const [ref, g] of nodeViews) {
      const body = layout.get(ref);
      g.setAttribute("transform", `translate(${body.x} ${body.y})`);
    }
    for (const { edge, line, hit, share } of edgeViews.values()) {
      const from = layout.get(edge.from);
      const to = layout.get(edge.to);
      const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      const ux = (to.x - from.x) / length;
      const uy = (to.y - from.y) / length;
      // From rim to rim, so the arrow's tip touches the node it points at.
      const ends = {
        x1: from.x + ux * from.r,
        y1: from.y + uy * from.r,
        x2: to.x - ux * (to.r + 1),
        y2: to.y - uy * (to.r + 1),
      };
      for (const element of [line, hit]) {
        for (const [name, value] of Object.entries(ends)) {
          element.setAttribute(name, String(value));
        }
      }
      share?.setAttribute("x", String((ends.x1 + ends.x2) / 2));
      share?.setAttribute("y", String((ends.y1 + ends.y2) / 2 - 4));
    }
    paintView();
  }

  function paintView() {
    world.setAttribute(
      "transform",
      `translate(${view.x} ${view.y}) scale(${view.k})`,
    );
  }

  /** A point of the page as a point of the canvas, in pixels. */
  function local(clientX, clientY) {
    const box = canvas.getBoundingClientRect();
    return { x: clientX - box.left, y: clientY - box.top };
  }

  /** Zooms by a factor, keeping the canvas point (x, y) where it is. */
  function zoomAt(x, y, factor) {
    const k = Math.min(Math.max(view.k * factor, ZOOM.min), ZOOM.max);
    view.x = x - ((x - view.x) * k) / view.k;
    view.y = y - ((y - view.y) * k) / view.k;
    view.k = k;
  }

  function zoomCentre(factor) {
    const box = canvas.getBoundingClientRect();
    zoomAt(box.width / 2, box.height / 2, factor);
    paintView();
  }

  /** Frames the whole graph in the canvas. */
  function fit() {
    const bodies = [...layout.nodes()];
    if (bodies.length === 0) return;
    const box = canvas.getBoundingClientRect();
    const left = Math.min(...bodies.map((b) => b.x - b.r));
    const right = Math.max(...bodies.map((b) => b.x + b.r));
    const top = Math.min(...bodies.map((b) => b.y - b.r));
    // The labels hang under the nodes.
    const bottom = Math.max(...bodies.map((b) => b.y + b.r + 16));
    const k = Math.min(
      (box.width - 2 * MARGIN) / (right - left || 1),
      (box.height - 2 * MARGIN) / (bottom - top || 1),
      1.5,
    );
    view.k = Math.min(Math.max(k, ZOOM.min), ZOOM.max);
    view.x = box.width / 2 - ((left + right) / 2) * view.k;
    view.y = box.height / 2 - ((top + bottom) / 2) * view.k;
    paintView();
  }

  /**
   * A node as drawn: a disc coloured by its category (a fortune gold, a
   * holding grey, as is an entity with no category yet) and its name under it.
   *
   * @param {import("/shared/constellation.js").MapNode} node
   */
  function nodeView(node) {
    const r = radius(node);
    const look = node.fortune
      ? "is-fortune"
      : node.category
        ? `category-${node.category}`
        : "is-holding";
    const g = svg(
      "g",
      {
        class: `node ${look}`,
        tabindex: 0,
        role: "button",
        "aria-label": node.fortune
          ? `${node.label}, fortune : la déplier ou la replier`
          : node.label,
      },
      svg("circle", { r }),
      svg("text", { class: "node-label", y: r + 13 }, node.label),
    );
    const activate = () => {
      select({ node: node.ref });
      if (node.fortune) toggle(node.ref);
    };
    g.addEventListener("click", activate);
    g.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        activate();
      }
    });
    return g;
  }

  /**
   * An edge as drawn: its line, styled by what it means, an arrow when it
   * has a direction, its share when a minority one, and a wider invisible
   * line to catch the finger.
   *
   * @param {import("/shared/constellation.js").MapEdge} edge
   */
  function edgeView(edge) {
    const stroke = strokeOf(edge);
    const directed = !EDGE_KINDS[edge.kind]?.symmetric;
    const line = svg("line", {
      class: `edge-line stroke-${stroke}`,
      "marker-end": directed ? `url(#arrow-${stroke})` : null,
    });
    const hit = svg("line", { class: "edge-hit" });
    const share =
      stroke === "minority" && edge.share_pct != null
        ? svg("text", { class: "edge-share" }, frenchShare(edge.share_pct))
        : null;
    const key = edgeKey(edge);
    const g = svg(
      "g",
      {
        class: "edge",
        tabindex: 0,
        role: "button",
        "aria-label": sentenceOf(edge),
      },
      line,
      share,
      hit,
    );
    g.addEventListener("click", () => select({ edge: key }));
    g.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        select({ edge: key });
      }
    });
    return { edge, g, line, hit, share };
  }

  /**
   * Unfolds a fortune, asking for its constellation the first time, or
   * folds it.
   *
   * @param {string} ref
   */
  async function toggle(ref) {
    if (unfolded.has(ref)) {
      unfolded.delete(ref);
      sync();
      return;
    }
    if (!fetched.has(ref)) {
      nodeViews.get(ref)?.classList.add("loading");
      const answer = await getJson(
        `/api/constellation/fortune?ref=${encodeURIComponent(ref)}`,
      );
      nodeViews.get(ref)?.classList.remove("loading");
      if (closed) return;
      if (answer.status !== 200) {
        panel.hidden = false;
        show(
          panel,
          h("p", {}, "Cette constellation ne répond pas. Réessayez."),
        );
        return;
      }
      fetched.set(ref, answer.body);
    }
    unfolded.set(ref, fetched.get(ref));
    sync();
  }

  /**
   * Lights the edges a source establishes, and the nodes they join; the
   * rest dims. "" lights everything.
   *
   * @param {string} chosen A site, as `sourceSite` names it.
   */
  function light(chosen) {
    site = chosen;
    sources.value = site;
    canvas.classList.toggle("filtering", site !== "");
    const lit = new Set();
    for (const { edge, g } of edgeViews.values()) {
      const on = site !== "" && sitesOf(edge).includes(site);
      g.classList.toggle("lit", on);
      if (on) lit.add(edge.from).add(edge.to);
    }
    for (const [ref, g] of nodeViews) g.classList.toggle("lit", lit.has(ref));
  }

  /**
   * Shows a node or an edge in the panel, and marks it; `{}` closes it.
   *
   * @param {{ node?: string, edge?: string }} item
   * @param {{ scroll?: boolean }} [options]
   */
  function select(item, { scroll = true } = {}) {
    selected = item;
    for (const [ref, g] of nodeViews) {
      g.classList.toggle("selected", ref === item.node);
    }
    for (const [key, { g }] of edgeViews) {
      g.classList.toggle("selected", key === item.edge);
    }
    const content = item.node
      ? nodePanel(graph.nodes.get(item.node))
      : item.edge
        ? edgePanel(graph.edges.get(item.edge))
        : null;
    panel.hidden = !content;
    if (!content) return;
    show(
      panel,
      h(
        "button",
        {
          type: "button",
          class: "quiet panel-close",
          "aria-label": "Fermer",
          onclick: () => select({}),
        },
        "×",
      ),
      content,
    );
    if (scroll) panel.scrollIntoView({ block: "nearest" });
  }

  /**
   * What the panel says of a node: name, description, image with its
   * credit, its fortune's facts when it is one, its links, its Wikidata
   * page.
   *
   * @param {import("/shared/constellation.js").MapNode} node
   */
  function nodePanel(node) {
    const { fortune, image } = node;
    const links = [...graph.edges.values()].filter(
      (e) => e.from === node.ref || e.to === node.ref,
    );
    const wikidata = wikidataUrl(node.ref);
    return h(
      "div",
      { class: "map-card" },
      image &&
        h(
          "figure",
          {},
          h("img", {
            src: image.url,
            alt: node.label,
            loading: "lazy",
            onerror: (event) => event.currentTarget.closest("figure")?.remove(),
          }),
          h("figcaption", {}, creditView(image)),
        ),
      node.category &&
        h("span", { class: "category" }, CATEGORIES[node.category]?.label),
      h("h3", {}, node.label),
      node.description &&
        h("p", { class: "card-description" }, node.description),
      fortune && [
        h(
          "p",
          { class: "answer-owner" },
          "Fortune : ",
          h("strong", {}, fortune.label),
          fortune.foreign && h("em", { class: "badge" }, "étranger"),
        ),
        amountOf(fortune.estimate) &&
          h(
            "p",
            {},
            `Estimée à ${amountOf(fortune.estimate)}`,
            citeView(fortune.estimate.sources, amountField(fortune.estimate)),
            ` (${rankingOf(fortune.estimate)}). `,
            sourcesView(fortune.estimate.sources),
          ),
        h(
          "p",
          {},
          sourcesView(
            fortune.sources,
            "Retenue d'après la source",
            "Retenue d'après les sources",
          ),
        ),
        h(
          "p",
          {},
          `${fortune.possessions} possession${fortune.possessions > 1 ? "s" : ""} dans la base. `,
          h(
            "button",
            {
              type: "button",
              class: "quiet",
              onclick: () => toggle(node.ref),
            },
            unfolded.has(node.ref) ? "Replier" : "Déplier",
          ),
        ),
      ],
      links.length > 0 && [
        h("h4", {}, "Ses liens"),
        h(
          "ul",
          { class: "map-links" },
          links.map((edge) =>
            h(
              "li",
              {},
              h(
                "button",
                {
                  type: "button",
                  class: "link-button",
                  onclick: () => select({ edge: edgeKey(edge) }),
                },
                sentenceOf(edge),
              ),
            ),
          ),
        ),
      ],
      wikidata &&
        h("p", { class: "source" }, outLink(wikidata, "Sa fiche Wikidata")),
    );
  }

  /**
   * What the panel says of an edge: the fact, since when, each value with
   * the numbers of its sources, the sources and the dates they were checked,
   * and each site's other facts a click away.
   *
   * @param {import("/shared/constellation.js").MapEdge} edge
   */
  function edgePanel(edge) {
    const stroke = strokeOf(edge);
    const end = (ref) =>
      h(
        "button",
        {
          type: "button",
          class: "link-button",
          onclick: () => select({ node: ref }),
        },
        graph.nodes.get(ref)?.label ?? ref,
      );
    const kind = EDGE_KINDS[edge.kind];
    return h(
      "div",
      { class: "map-card" },
      h("span", { class: "category" }, STROKES[stroke].label),
      h(
        "h3",
        {},
        end(edge.from),
        " ",
        h(
          "span",
          { class: "kind" },
          kind?.label ?? edge.kind,
          edge.share_pct != null && [
            ` ${frenchShare(edge.share_pct)}`,
            citeView(edge.sources, "share_pct"),
            " de",
          ],
        ),
        " ",
        end(edge.to),
        citeView(edge.sources, "fact"),
      ),
      edge.start_on &&
        h(
          "p",
          {},
          `Depuis ${frenchDate(edge.start_on)}`,
          citeView(edge.sources, "start_on"),
          ".",
        ),
      h("p", {}, sourcesView(edge.sources)),
      sitesOf(edge).map((cited) =>
        h(
          "p",
          {},
          h(
            "button",
            {
              type: "button",
              class: "quiet",
              onclick: () => light(site === cited ? "" : cited),
            },
            site === cited
              ? "Éteindre"
              : `Allumer tout ce que ${cited} a établi`,
          ),
        ),
      ),
      h(
        "p",
        { class: "note" },
        "Les participations changent de main : chaque fait porte la date de sa dernière vérification.",
      ),
    );
  }

  /**
   * An edge in words: « Holdingco possède 48 % de Le Quotidien ».
   *
   * @param {import("/shared/constellation.js").MapEdge} edge
   */
  function sentenceOf(edge) {
    const name = (ref) => graph.nodes.get(ref)?.label ?? ref;
    const kind = EDGE_KINDS[edge.kind]?.label ?? edge.kind;
    const share =
      edge.share_pct != null ? ` ${frenchShare(edge.share_pct)} de` : "";
    return `${name(edge.from)} ${kind}${share} ${name(edge.to)}`;
  }
}

/**
 * An estimate's amount as read: in euros, else in dollars (never converted),
 * or null when the ranking gave only a rank.
 *
 * @param {{ amount_eur: number | null, amount_usd: number | null } | null} estimate
 * @returns {string | null}
 */
function amountOf(estimate) {
  if (estimate?.amount_eur > 0) return frenchAmount(estimate.amount_eur);
  if (estimate?.amount_usd > 0) return frenchAmount(estimate.amount_usd, "$");
  return null;
}

/**
 * The field of the amount `amountOf` shows, for its citation.
 *
 * @param {{ amount_eur: number | null }} estimate
 * @returns {string}
 */
function amountField(estimate) {
  return estimate.amount_eur > 0 ? "amount_eur" : "amount_usd";
}

/**
 * A ranking as its estimate names it: « Challenges 2026, 1er ».
 *
 * @param {{ ranking: string, year: number, rank: number | null }} estimate
 */
function rankingOf({ ranking, year, rank }) {
  const name = ranking.charAt(0).toUpperCase() + ranking.slice(1);
  const place = rank == null ? "" : `, ${rank === 1 ? "1er" : `${rank}e`}`;
  return `${name} ${year}${place}`;
}
