import { EDGE_KINDS } from "/shared/edge-kinds.js";
import {
  NO_FILTERS,
  categoriesOf,
  isOwned,
  litOf,
  pathOf,
  previewOf,
  refOfPath,
  strokesOf,
} from "/shared/find.js";
import { frenchShare } from "/shared/format.js";
import { IMAGE_KINDS } from "/shared/image-kinds.js";
import {
  BEND,
  STROKES,
  SWATCHES,
  bendsOf,
  byImportance,
  curveOf,
  edgeKey,
  fortuneLinksOf,
  linkFadeOf,
  initialsOf,
  pictureOf,
  placeLabels,
  revealOf,
  sourcesOf,
  strokeOf,
  swatchOf,
  wholeAt,
} from "/shared/map.js";
import { fortunesOf } from "/shared/ownership.js";
import { getJson } from "./api.js";
import { h, show, svg } from "./dom.js";
import { edgePanel, linkPanel, nodePanel, sentenceOf } from "./panel.js";
import { searchBox } from "./search.js";

/**
 * The map, full screen (docs/DESIGN.md § The map): the whole graph from
 * `/api/map` (docs/API.md), drawn where the server laid it out, so a node is
 * always in the same place. The zoom decides what shows: each level fades in
 * past its threshold (`REVEAL`, `revealOf`), an edge with the deeper of its
 * ends, and the lines between fortunes that share a node show from afar
 * until the zoom reaches the nodes that carry them. What is chosen, its
 * path up to its fortunes and its neighbours always show (`pinned`). Labels
 * claim their room by importance and never overlap (`placeLabels`). Close
 * up, a disc shows its image, or its initials when it has none (`PICTURES`,
 * `pictureOf`); an image is asked for only once its disc is shown, on
 * screen and large enough, so a far view downloads none. A click
 * on a node or an edge asks for its detail and opens the panel. The
 * search centres the view on a node and opens it; a node open is at
 * `/e/<ref>`, the browser's history following each item opened. The
 * filters (a category, a kind of line, a site) light what they ask and dim
 * the rest (`litOf`). The view pans and zooms with the mouse, the wheel,
 * one finger or two, and three buttons.
 */

/** How far the view zooms out and in, relative to the frame of the whole map. */
const ZOOM = Object.freeze({ min: 0.5, max: 40, step: 1.5 });

/**
 * The labels on screen, in pixels: the font of each kind (as `css/site.css`
 * sets it), the gap under a disc, and the room kept around a label.
 */
const LABEL = Object.freeze({
  node: "11px",
  fortune: "600 13px",
  share: "11px",
  gap: 3,
  pad: 2,
});

/**
 * How much of its disc an image fills: a photo is cropped to the whole
 * disc; a logo is shown whole in the square this part of the radius
 * spans, inside the ring.
 */
const LOGO = 0.62;

/** The arrow's length on screen, in pixels, whatever the zoom. */
const ARROW = 7;

/** How far a press moves, in pixels, before it pans instead of clicking. */
const DRAG = 6;

/** The gap kept around the map when the view frames it, in pixels. */
const MARGIN = 40;

/**
 * How close the view comes to a node it centres on: past the zoom its
 * level shows whole (`wholeAt`), and at least this many times the frame
 * of the whole map.
 */
const FOCUS = Object.freeze({ beyond: 1.25, framed: 3 });

/**
 * What the panel shows: a node, an edge (by `edgeKey`), or a link between
 * two fortunes (by its key, `fortuneLinksOf`); none closes it.
 *
 * @typedef {{ node?: string, edge?: string, link?: string }} Item
 */

/**
 * Opens the map.
 *
 * @param {object} elements
 * @param {HTMLElement} elements.frame Where the map is drawn.
 * @param {HTMLElement} elements.panel The panel, hidden until a click.
 * @param {HTMLElement} elements.legend The legend's body.
 * @param {HTMLInputElement} elements.search The search box.
 * @param {HTMLElement} elements.results The search's results.
 * @param {HTMLDetailsElement} elements.filters The filters, holding the
 *   selects `#categories`, `#strokes` and `#sites`, and `#unfilter`.
 */
export async function showMap({
  frame,
  panel,
  legend,
  search,
  results,
  filters,
}) {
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
  const links = new Map(
    fortuneLinksOf(body.nodes).map((link) => [link.key, link]),
  );
  const deepest = Math.max(0, ...body.nodes.map((node) => node.level));
  /** The level an edge shows from: its deeper end's. */
  const levelOf = (edge) =>
    Math.max(nodes.get(edge.from).level, nodes.get(edge.to).level);
  /** Details already asked for, by `node:<ref>` or `edge:<key>`. */
  const details = new Map();
  /** The view: a translation in pixels, then a zoom. */
  const view = { x: 0, y: 0, k: 1 };
  /** The zoom that frames the whole map; ZOOM is relative to it. */
  let framed = 1;
  /** What the panel shows. */
  let selected = /** @type {Item} */ ({});
  /** What shows whatever the zoom: the item chosen and what leads to it. */
  let pinned = { nodes: new Set(), edges: new Set() };
  /** Whether the labels are waiting for the next frame to be placed. */
  let placing = false;
  /** What the filters ask (`litOf`). */
  let asked = /** @type {import("/shared/find.js").Filters} */ ({
    ...NO_FILTERS,
  });

  /**
   * Each node as drawn, with its image once asked for and how visible its
   * picture was last painted (`pictureOf`).
   *
   * @type {Map<string, { g: SVGElement, label: SVGElement,
   *   picture: SVGElement | null, painted: number }>}
   */
  const nodeViews = new Map();
  /** @typedef {{ x: number, y: number }} Point */
  /** @type {Map<string, { g: SVGElement, share: SVGElement | null, mid: Point }>} */
  const edgeViews = new Map();
  /** @type {Map<string, { g: SVGElement, count: SVGElement, mid: Point }>} */
  const linkViews = new Map();
  /** How wide each label is at its font, in pixels, measured once. */
  const widths = new Map();
  const measure = document.createElement("canvas").getContext("2d");
  const font = getComputedStyle(document.body).fontFamily;
  /** The nodes in the order their labels claim room. */
  const ranked = [...nodes.values()].sort(byImportance);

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
          markerUnits: "userSpaceOnUse",
          orient: "auto-start-reverse",
        },
        svg("path", { d: "M0,0 L10,5 L0,10 z", class: "arrow" }),
      ),
      // One clip for every photo: a disc the size of the image's own box.
      svg(
        "clipPath",
        { id: "disc", clipPathUnits: "objectBoundingBox" },
        svg("circle", { cx: 0.5, cy: 0.5, r: 0.5 }),
      ),
    ),
    world,
  );

  const bends = bendsOf(edges.values());
  const shares = svg("g", {});
  const labels = svg("g", {});
  const counts = svg("g", {});
  world.append(
    svg(
      "g",
      {},
      [...links.values()].map((link) => {
        const drawn = linkView(link);
        linkViews.set(link.key, drawn);
        counts.append(drawn.count);
        return drawn.g;
      }),
    ),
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
    // Fortunes last, so they are drawn over what they hold.
    svg(
      "g",
      {},
      [...nodes.values()].reverse().map((node) => {
        const drawn = nodeView(node);
        nodeViews.set(node.ref, drawn);
        labels.append(drawn.label);
        return drawn.g;
      }),
    ),
    // Words over every disc and line, so a label is never hidden.
    shares,
    counts,
    labels,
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
  show(legend, legendView());

  const selects = {
    category: /** @type {HTMLSelectElement} */ (
      filters.querySelector("#categories")
    ),
    stroke: /** @type {HTMLSelectElement} */ (
      filters.querySelector("#strokes")
    ),
    site: /** @type {HTMLSelectElement} */ (filters.querySelector("#sites")),
  };
  const counted = (count, word) => `${count} ${word}${count > 1 ? "s" : ""}`;
  const offered = {
    category: categoriesOf(nodes.values()).map(({ code, label, count }) => ({
      value: code,
      text: `${label} (${counted(count, "nœud")})`,
    })),
    stroke: strokesOf(edges.values()).map(({ code, label, count }) => ({
      value: code,
      text: `${label} (${counted(count, "trait")})`,
    })),
    site: sourcesOf(edges.values()).map(({ site, count }) => ({
      value: site,
      text: `${site} (${counted(count, "fait")})`,
    })),
  };
  const anyOf = { category: "toutes", stroke: "tous", site: "toutes" };
  for (const [name, select] of Object.entries(selects)) {
    show(
      select,
      h("option", { value: "" }, anyOf[name]),
      offered[name].map(({ value, text }) => h("option", { value }, text)),
    );
    select.addEventListener("change", () =>
      filterBy({ ...asked, [name]: select.value }),
    );
  }
  filters
    .querySelector("#unfilter")
    ?.addEventListener("click", () => filterBy({ ...NO_FILTERS }));
  filters.removeAttribute("hidden");

  searchBox({
    input: search,
    results,
    nodes,
    choose: (ref) => {
      select({ node: ref });
      focusOn(ref);
    },
  });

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
  window.addEventListener("popstate", (event) => {
    const item = event.state?.item ?? itemOfPath();
    select(item, { remember: false });
    if (item.node) focusOn(item.node);
  });

  fit();
  const opened = itemOfPath();
  history.replaceState({ item: opened }, "", location.href);
  if (opened.node) {
    select(opened, { remember: false });
    focusOn(opened.node);
  } else if (refOfPath(location.pathname)) {
    history.replaceState({ item: {} }, "", "/");
  }

  /**
   * A node as drawn: a disc painted with its swatch, shown with its level,
   * its initials, shown close up until its image has loaded (or for good
   * without one), and its name, kept apart to be drawn over everything and
   * placed beside the disc where it fits (`placeAll`).
   *
   * @param {import("/shared/map.js").MapNode} node
   */
  function nodeView(node) {
    const initials = initialsOf(node.label);
    const g = svg(
      "g",
      {
        class: `node swatch-${swatchOf(node)}${node.fortune ? " is-fortune" : ""}`,
        transform: `translate(${node.x} ${node.y})`,
        style: `${levelStyle("reveal", node.level)}; --picture: 0`,
        tabindex: 0,
        role: "button",
        "aria-label": node.label,
      },
      svg("circle", { class: "disc", r: node.r }),
      svg(
        "text",
        {
          class: "monogram",
          "font-size": node.r * (initials.length > 1 ? 0.8 : 1),
          "aria-hidden": "true",
        },
        initials,
      ),
      svg("circle", { class: "ring", r: node.r }),
    );
    const label = svg(
      "text",
      {
        class: `node-label${node.fortune ? " is-fortune" : ""}`,
        style: levelStyle("reveal", node.level),
      },
      node.label,
    );
    activate(g, { node: node.ref });
    return { g, label, picture: null, painted: 0 };
  }

  /**
   * A node's image, filling its disc as its kind asks (`IMAGE_KINDS`'
   * `fit`); the disc keeps its initials until the image has loaded, and for
   * good if it fails.
   *
   * @param {import("/shared/map.js").MapNode} node
   * @param {SVGElement} g The node's group.
   */
  function pictureView(node, g) {
    const cover = IMAGE_KINDS[node.image.kind]?.fit === "cover";
    const half = cover ? node.r : node.r * LOGO;
    const image = svg("image", {
      href: node.image.url,
      x: -half,
      y: -half,
      width: 2 * half,
      height: 2 * half,
      preserveAspectRatio: cover ? "xMidYMid slice" : "xMidYMid meet",
      "clip-path": cover ? "url(#disc)" : null,
      decoding: "async",
      onload: () => g.classList.add("has-picture"),
      onerror: () => picture.remove(),
    });
    const picture = svg(
      "g",
      { class: "picture", "aria-hidden": "true" },
      cover ? null : svg("circle", { class: "backdrop", r: node.r }),
      image,
    );
    return picture;
  }

  /**
   * A line between two fortunes that share nodes, with how many, a curve
   * like an edge's, shown from afar and faded as the zoom reaches the nodes
   * that carry it, never quite out (`linkFadeOf`).
   *
   * @param {ReturnType<typeof fortuneLinksOf>[number]} link
   */
  function linkView(link) {
    const curve = curveOf(nodes.get(link.from), nodes.get(link.to), BEND.first);
    const style = levelStyle("fade", link.level);
    const g = svg(
      "g",
      {
        class: "fortune-link",
        style,
        tabindex: 0,
        role: "button",
        "aria-label": linkSentence(link),
      },
      svg("path", { class: "fortune-link-line", d: curve.d }),
      svg("path", { class: "edge-hit", d: curve.d }),
    );
    const count = svg(
      "text",
      { class: "link-count", x: curve.mid.x, y: curve.mid.y, style },
      String(link.carriers.length),
    );
    activate(g, { link: link.key });
    return { g, count, mid: curve.mid };
  }

  /**
   * A fortune link in words: « Personne Un et Famille Deux : 2 en commun ».
   *
   * @param {ReturnType<typeof fortuneLinksOf>[number]} link
   */
  function linkSentence(link) {
    return `${nodes.get(link.from).label} et ${nodes.get(link.to).label} : ${link.carriers.length} en commun`;
  }

  /**
   * The style that shows an element with a level: its opacity and
   * visibility (`--shown`, `--seen` in `css/site.css`), read from custom
   * properties of the canvas set at each zoom (`paintView`), `reveal`
   * fading in with the level, `fade` out.
   *
   * @param {"reveal" | "fade"} way
   * @param {number} level
   */
  function levelStyle(way, level) {
    const name = `--${way}-${level}`;
    return `--shown: var(${name}); --seen: var(${name}-v)`;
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
    const style = levelStyle("reveal", levelOf(edge));
    const share =
      edge.share_pct != null
        ? svg(
            "text",
            { class: "edge-share", x: curve.mid.x, y: curve.mid.y, style },
            frenchShare(edge.share_pct),
          )
        : null;
    const context = panelContext();
    const g = svg(
      "g",
      {
        class: "edge",
        style,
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
    return { g, share, mid: curve.mid };
  }

  /**
   * Makes an element open an item in the panel, by a click or a key.
   *
   * @param {SVGElement} element
   * @param {Item} item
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

  /**
   * Moves the world to the view, shows each level as much as the zoom
   * allows, and places the labels at the next frame.
   */
  function paintView() {
    world.setAttribute(
      "transform",
      `translate(${view.x} ${view.y}) scale(${view.k})`,
    );
    canvas.style.setProperty("--k", String(view.k));
    for (let level = 0; level <= deepest; level++) {
      const shown = revealOf(level, view.k);
      for (const [way, value] of [
        ["reveal", shown],
        ["fade", linkFadeOf(level, view.k)],
      ]) {
        canvas.style.setProperty(`--${way}-${level}`, String(value));
        canvas.style.setProperty(
          `--${way}-${level}-v`,
          value > 0 ? "visible" : "hidden",
        );
      }
    }
    const arrow = canvas.querySelector("#arrow");
    arrow.setAttribute("markerWidth", String(ARROW / view.k));
    arrow.setAttribute("markerHeight", String(ARROW / view.k));
    if (!placing) {
      placing = true;
      requestAnimationFrame(() => {
        placing = false;
        placeAll();
      });
    }
  }

  /**
   * Shows the labels that fit: the pinned nodes' first, then every node
   * shown at least half by importance, each under its disc, else above, to
   * its right or its left; then the counts of the links between fortunes,
   * then the shares. A label off screen, or over another label or a disc
   * shown, waits; a node's label moves to where it fits.
   */
  function placeAll() {
    const box = canvas.getBoundingClientRect();
    const onScreen = (b) =>
      b.x + b.w > 0 && b.y + b.h > 0 && b.x < box.width && b.y < box.height;
    const at = (x, y) => ({ x: x * view.k + view.x, y: y * view.k + view.y });
    paintPictures(onScreen, at);
    const sizeOf = (text, kind) => ({
      w: widthOf(text, kind) + 2 * LABEL.pad,
      h: parseFloat(LABEL[kind].split(" ").pop()) * 1.3,
    });
    /** A label centred on a point of the world, in one place. */
    const centred = (key, point, text, kind) => {
      const { w, h } = sizeOf(text, kind);
      const p = at(point.x, point.y);
      return { key, options: [{ x: p.x - w / 2, y: p.y - h / 2, w, h }] };
    };
    const shows = (level, pin) => pin || revealOf(level, view.k) >= 0.5;
    const shown = ranked.filter((node) =>
      shows(node.level, pinned.nodes.has(node.ref)),
    );
    const obstacles = shown.map((node) => {
      const p = at(node.x, node.y);
      const r = node.r * view.k;
      return { x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r };
    });
    const labelsWanted = [];
    for (const node of [
      ...shown.filter((n) => pinned.nodes.has(n.ref)),
      ...shown.filter((n) => !pinned.nodes.has(n.ref)),
    ]) {
      const { w, h } = sizeOf(node.label, node.fortune ? "fortune" : "node");
      const p = at(node.x, node.y);
      const out = node.r * view.k + LABEL.gap;
      const options = [
        { x: p.x - w / 2, y: p.y + out, w, h },
        { x: p.x - w / 2, y: p.y - out - h, w, h },
        { x: p.x + out, y: p.y - h / 2, w, h },
        { x: p.x - out - w, y: p.y - h / 2, w, h },
      ].filter(onScreen);
      labelsWanted.push({ key: `n:${node.ref}`, options });
    }
    for (const link of links.values()) {
      if (revealOf(link.level, view.k) >= 0.5) continue;
      const { mid } = linkViews.get(link.key);
      const text = String(link.carriers.length);
      labelsWanted.push(centred(`l:${link.key}`, mid, text, "share"));
    }
    for (const [key, edge] of edges) {
      if (edge.share_pct == null) continue;
      if (!shows(levelOf(edge), pinned.edges.has(key))) continue;
      const { mid } = edgeViews.get(key);
      const text = frenchShare(edge.share_pct);
      const wanted = centred(`e:${key}`, mid, text, "share");
      if (onScreen(wanted.options[0])) labelsWanted.push(wanted);
    }
    const kept = placeLabels(labelsWanted, { obstacles });
    for (const [ref, { label }] of nodeViews) {
      const place = kept.get(`n:${ref}`);
      label.classList.toggle("placed", Boolean(place));
      if (!place) continue;
      label.setAttribute(
        "x",
        String((place.x + place.w / 2 - view.x) / view.k),
      );
      label.setAttribute(
        "y",
        String((place.y + place.h / 2 - view.y) / view.k),
      );
    }
    for (const [key, { count }] of linkViews) {
      count.classList.toggle("placed", kept.has(`l:${key}`));
    }
    for (const [key, { share }] of edgeViews) {
      share?.classList.toggle("placed", kept.has(`e:${key}`));
    }
  }

  /**
   * Shows each disc's image or initials as much as its size on screen
   * allows (`pictureOf`), and asks for an image the first time its disc is
   * shown, on screen and large enough: the images of a far view, or of a
   * part of the map never visited, are never downloaded.
   *
   * @param {(box: { x: number, y: number, w: number, h: number }) => boolean} onScreen
   * @param {(x: number, y: number) => { x: number, y: number }} at
   */
  function paintPictures(onScreen, at) {
    for (const [ref, drawn] of nodeViews) {
      const node = nodes.get(ref);
      const shown = pictureOf(node.r, view.k);
      if (shown !== drawn.painted) {
        drawn.g.style.setProperty("--picture", String(shown));
        drawn.painted = shown;
      }
      if (shown === 0 || !node.image || drawn.picture) continue;
      if (!pinned.nodes.has(ref) && revealOf(node.level, view.k) === 0)
        continue;
      const p = at(node.x, node.y);
      const r = node.r * view.k;
      if (!onScreen({ x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r })) continue;
      drawn.picture = pictureView(node, drawn.g);
      drawn.g.querySelector(".monogram").before(drawn.picture);
    }
  }

  /**
   * How wide a text is drawn in a kind of label, in pixels.
   *
   * @param {string} text
   * @param {keyof typeof LABEL} kind
   */
  function widthOf(text, kind) {
    const key = `${kind}:${text}`;
    if (!widths.has(key)) {
      measure.font = `${LABEL[kind]} ${font}`;
      widths.set(key, measure.measureText(text).width);
    }
    return widths.get(key);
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
   * Lights what the filters ask (`litOf`): the nodes and lines they let
   * through; the rest dims.
   *
   * @param {import("/shared/find.js").Filters} wanted
   */
  function filterBy(wanted) {
    asked = wanted;
    for (const [name, select] of Object.entries(selects)) {
      select.value = asked[name];
    }
    const active = Object.values(asked).filter((value) => value !== "").length;
    filters.querySelector("summary").textContent =
      active > 0 ? `Filtres (${active})` : "Filtres";
    const lit = litOf(nodes.values(), edges.values(), asked);
    canvas.classList.toggle("filtering", lit != null);
    for (const [key, { g, share }] of edgeViews) {
      const on = lit?.edges.has(key) ?? false;
      g.classList.toggle("lit", on);
      share?.classList.toggle("lit", on);
    }
    for (const [ref, { g, label }] of nodeViews) {
      const on = lit?.nodes.has(ref) ?? false;
      g.classList.toggle("lit", on);
      label.classList.toggle("lit", on);
    }
    if (selected.edge) select(selected, { remember: false });
  }

  /**
   * Lights the lines a site establishes, alone or with the other filters;
   * "" lets every site through.
   *
   * @param {string} site A site, as `sourceSite` names it.
   */
  function light(site) {
    filterBy({ ...asked, site });
  }

  /**
   * Centres the view on a node, close enough to see it among its own
   * (`FOCUS`), in the room the panel leaves: left of the drawer, above the
   * sheet, under the bar on top.
   *
   * @param {string} ref
   */
  function focusOn(ref) {
    const node = nodes.get(ref);
    if (!node) return;
    const box = canvas.getBoundingClientRect();
    const top =
      /** @type {HTMLElement | null} */ (document.querySelector(".topbar"))
        ?.offsetHeight ?? 0;
    let right = box.width;
    let bottom = box.height;
    if (!panel.hidden) {
      const room = panel.getBoundingClientRect();
      if (room.left > box.width / 2) right = room.left;
      else if (room.top > box.height / 2) bottom = room.top;
    }
    const k = Math.min(
      Math.max(
        view.k,
        wholeAt(node.level) * FOCUS.beyond,
        framed * FOCUS.framed,
      ),
      ZOOM.max * framed,
    );
    view.k = k;
    view.x = right / 2 - node.x * k;
    view.y = top + (bottom - top) / 2 - node.y * k;
    paintView();
  }

  /** The item the page's URL names: a node at `/e/<ref>` the map shows. */
  function itemOfPath() {
    const ref = refOfPath(location.pathname);
    return ref && nodes.has(ref) ? { node: ref } : {};
  }

  /**
   * Puts the item in the URL and the browser's history: a node at
   * `/e/<ref>` with its title (`previewOf`), anything else at `/`.
   *
   * @param {Item} item
   */
  function remember(item) {
    document.title = titleOf(item);
    if (JSON.stringify(history.state?.item ?? {}) === JSON.stringify(item)) {
      return;
    }
    history.pushState({ item }, "", item.node ? pathOf(item.node) : "/");
  }

  /**
   * The page's title for an item: a node's (`previewOf`, « Qui possède Le
   * Monde ? · Tres Comas »), else the site's.
   *
   * @param {Item} item
   */
  function titleOf(item) {
    const node = item.node ? nodes.get(item.node) : null;
    return previewOf(node ?? null, {
      labelOf: (ref) => nodes.get(ref)?.label,
      owned: node ? isOwned(node.ref, edges.values()) : false,
    }).title;
  }

  /** What the panel's content needs of the map. */
  function panelContext() {
    return {
      node: (ref) => nodes.get(ref),
      edgesOf: (ref) => touching.get(ref) ?? [],
      select,
      site: asked.site,
      light,
    };
  }

  /**
   * What an item pins, so it shows whatever the zoom: a node, its path up to
   * each of its fortunes and its neighbours; an edge and its ends, with
   * their paths; a link between fortunes, the nodes that carry it, with
   * their paths.
   *
   * @param {Item} item
   */
  function pinsOf(item) {
    const pins = { nodes: new Set(), edges: new Set() };
    const isFortune = (ref) => nodes.get(ref)?.fortune ?? false;
    const pathOf = (ref) => {
      pins.nodes.add(ref);
      for (const chain of fortunesOf(ref, edges.values(), isFortune, {
        linked: true,
      }).values()) {
        for (const edge of chain) {
          pins.edges.add(edgeKey(edge));
          pins.nodes.add(edge.from).add(edge.to);
        }
      }
    };
    if (item.node) {
      pathOf(item.node);
      for (const edge of touching.get(item.node) ?? []) {
        pins.edges.add(edgeKey(edge));
        pins.nodes.add(edge.from).add(edge.to);
      }
    } else if (item.edge) {
      const edge = edges.get(item.edge);
      pins.edges.add(item.edge);
      pathOf(edge.from);
      pathOf(edge.to);
    } else if (item.link) {
      for (const ref of links.get(item.link).carriers) pathOf(ref);
    }
    return pins;
  }

  /**
   * Shows a node, an edge or a link between fortunes in the panel, marks it
   * and pins what leads to it; `{}` closes it. The detail of a node or an
   * edge is asked for once. Unless told, the item goes in the URL and the
   * browser's history (`remember`).
   *
   * @param {Item} item
   * @param {{ remember?: boolean }} [options]
   */
  async function select(item, { remember: keep = true } = {}) {
    selected = item;
    if (keep) remember(item);
    else document.title = titleOf(item);
    pinned = pinsOf(item);
    for (const [ref, { g, label }] of nodeViews) {
      g.classList.toggle("selected", ref === item.node);
      g.classList.toggle("pinned", pinned.nodes.has(ref));
      label.classList.toggle("pinned", pinned.nodes.has(ref));
    }
    const near = new Set((touching.get(item.node) ?? []).map(edgeKey));
    for (const [key, { g, share }] of edgeViews) {
      g.classList.toggle("selected", key === item.edge);
      g.classList.toggle("touching", near.has(key));
      g.classList.toggle("pinned", pinned.edges.has(key));
      share?.classList.toggle("pinned", pinned.edges.has(key));
    }
    for (const [key, { g }] of linkViews) {
      g.classList.toggle("selected", key === item.link);
    }
    paintView();
    if (!item.node && !item.edge && !item.link) {
      panel.hidden = true;
      return;
    }
    if (item.link) {
      panel.hidden = false;
      show(
        panel,
        closeButton(),
        h("div", {}, linkPanel(links.get(item.link), panelContext())),
      );
      panel.scrollTop = 0;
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
