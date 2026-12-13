import { isCategory } from "./categories.js";
import { EDGE_KINDS } from "./edge-kinds.js";
import { sourceSite } from "./format.js";
import { fortunesOf } from "./ownership.js";

/**
 * The map (docs/DESIGN.md § The map), as both sides need it: how a line is
 * drawn, how big a node is, where every node sits, the curve of an edge,
 * and which sites the edges cite. The server lays the map out once per
 * graph (`layoutMap`, src/shared/layout.js) and sends the positions; the
 * page draws them. Pure, so it is tested without a browser.
 */

/**
 * A node as `GET /api/map` sends it (docs/API.md).
 *
 * @typedef {object} MapNode
 * @property {string} ref
 * @property {string} label
 * @property {string | null} category
 * @property {boolean} fortune Whether it is a fortune.
 * @property {string[]} fortunes The fortunes whose constellation holds it:
 *   itself for a fortune.
 * @property {number} level How deep it sits below the fortunes
 *   (`levelsOf`): 0 for a fortune; a holding or a group adds none.
 * @property {number | null} x Its place; null for a fortune with no line,
 *   which the map does not draw (search and its page still find it).
 * @property {number | null} y
 * @property {number} r
 * @property {{ url: string, kind: string } | null} image The image its disc
 *   shows close up (`PICTURES`), its credit in the node's detail; null
 *   without one, the disc then showing its initials (`initialsOf`).
 */

/**
 * An edge as `GET /api/map` sends it.
 *
 * @typedef {object} MapEdge
 * @property {string} from
 * @property {string} to
 * @property {string} kind
 * @property {number | null} share_pct
 * @property {boolean} controls
 * @property {string[]} sites The sites its sources are on (`sitesOf`).
 */

/**
 * How a line is drawn, by what the edge means, with the legend's words
 * (French, read by players) and the length the layout gives it. The CSS
 * names the style `stroke-<code>`.
 *
 * @type {Readonly<Record<string, Readonly<{ label: string, length: number }>>>}
 */
export const STROKES = Object.freeze({
  control: Object.freeze({ label: "contrôle", length: 50 }),
  minority: Object.freeze({ label: "participation minoritaire", length: 90 }),
  family: Object.freeze({ label: "famille", length: 45 }),
  board: Object.freeze({ label: "siège au conseil", length: 90 }),
});

/**
 * The stroke of an edge, from its kind (`EDGE_KINDS`): a share that makes
 * the thing the owner's is control, one that does not is a minority share,
 * a kinship or a membership is family, and a seat that hands nothing over
 * is a board seat.
 *
 * @param {{ kind: string, controls?: boolean }} edge
 * @returns {keyof typeof STROKES}
 */
export function strokeOf(edge) {
  const kind = EDGE_KINDS[edge.kind];
  if (!kind || kind.belongs === "never") return "board";
  if (kind.holder !== "from") return "family";
  return kind.belongs === "controls" && !edge.controls ? "minority" : "control";
}

/**
 * The key an edge is known by: its ends and kind, as the database keys it.
 *
 * @param {{ from: string, to: string, kind: string }} edge
 * @returns {string}
 */
export function edgeKey(edge) {
  return `${edge.from}|${edge.to}|${edge.kind}`;
}

/**
 * The edges the map draws as lines, read as a family tree: a family line
 * the others already show is left out (a web of siblings is what crossed
 * most on the map). The fact stays stored and in the edges sent; only the
 * drawing folds it.
 *
 * - Siblings: those tied by `sibling_of` or a shared parent form a
 *   group; two who share a parent on the map are joined by that parent's
 *   fan, and of the sibling lines only those that join what is not yet
 *   joined are drawn, those touching a sibling with a parent first.
 * - Memberships: a person whose parent is a member of the same family is
 *   shown in it through that parent.
 *
 * @template {{ from: string, to: string, kind: string }} E
 * @param {ReadonlyArray<E>} edges
 * @returns {E[]}
 */
export function foldFamily(edges) {
  /** @type {Map<string, Set<string>>} */
  const parents = new Map();
  /** @type {Map<string, Set<string>>} */
  const families = new Map();
  for (const edge of edges) {
    const [of, at] =
      edge.kind === "parent_of"
        ? [parents, edge.to]
        : edge.kind === "member_of"
          ? [families, edge.from]
          : [null, null];
    if (!of) continue;
    if (!of.has(at)) of.set(at, new Set());
    of.get(at).add(edge.kind === "parent_of" ? edge.from : edge.to);
  }
  /** @type {Map<string, string>} */
  const group = new Map();
  const find = (id) => {
    let at = id;
    while (group.has(at) && group.get(at) !== at) at = group.get(at);
    return at;
  };
  const join = (a, b) => {
    const [x, y] = [find(a), find(b)];
    if (x === y) return false;
    group.set(x, y);
    group.set(y, y);
    return true;
  };
  // A parent's first child: the parent's fan joins the others to it.
  /** @type {Map<string, string>} */
  const firstChild = new Map();
  for (const [child, above] of parents) {
    for (const p of above) {
      if (firstChild.has(p)) join(child, firstChild.get(p));
      else firstChild.set(p, child);
    }
  }
  const hasParent = (id) => parents.has(id);
  const siblings = edges
    .filter((edge) => edge.kind === "sibling_of")
    .sort(
      (a, b) =>
        Number(hasParent(b.from) || hasParent(b.to)) -
        Number(hasParent(a.from) || hasParent(a.to)),
    );
  const kept = new Set(siblings.filter((edge) => join(edge.from, edge.to)));
  return edges.filter((edge) => {
    if (edge.kind === "sibling_of") return kept.has(edge);
    if (edge.kind !== "member_of") return true;
    return ![...(parents.get(edge.from) ?? [])].some((p) =>
      families.get(p)?.has(edge.to),
    );
  });
}

/**
 * The children the page draws from the middle of their parents' line, as a
 * family tree does: a child of two parents tied by a `spouse_of` line
 * gets one line from that line's middle, standing for both `parent_of`
 * edges; the other parent's line is folded into it (`folded`), the fact
 * still stored and sent.
 *
 * @param {Iterable<{ from: string, to: string, kind: string }>} edges The
 *   lines drawn.
 * @returns {Map<string, { spouse: string, folded: string }>} Keyed by the
 *   `edgeKey` of the `parent_of` edge drawn from the middle; `spouse` and
 *   `folded` are edge keys too.
 */
export function couplesOf(edges) {
  /** @type {Map<string, string>} */
  const spouses = new Map();
  /** @type {Map<string, Array<{ from: string, to: string, kind: string }>>} */
  const parents = new Map();
  for (const edge of edges) {
    if (edge.kind === "spouse_of") {
      spouses.set(`${edge.from}|${edge.to}`, edgeKey(edge));
      spouses.set(`${edge.to}|${edge.from}`, edgeKey(edge));
    } else if (edge.kind === "parent_of") {
      if (!parents.has(edge.to)) parents.set(edge.to, []);
      parents.get(edge.to).push(edge);
    }
  }
  /** @type {Map<string, { spouse: string, folded: string }>} */
  const couples = new Map();
  for (const lines of parents.values()) {
    const sorted = [...lines].sort((a, b) => (a.from < b.from ? -1 : 1));
    const used = new Set();
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const [a, b] = [sorted[i], sorted[j]];
        const spouse = spouses.get(`${a.from}|${b.from}`);
        if (!spouse || used.has(a) || used.has(b)) continue;
        used.add(a).add(b);
        couples.set(edgeKey(a), { spouse, folded: edgeKey(b) });
      }
    }
  }
  return couples;
}

/**
 * The radii of nodes, in the layout's units: a holding or a group is a small
 * waypoint, any other node a disc from `node` to `nodeMax` by how much it
 * holds, a fortune a larger one by its measure.
 */
export const RADII = Object.freeze({
  waypoint: 4,
  node: 7,
  nodeMax: 15,
  fortuneMin: 16,
  fortuneMax: 40,
});

/** The categories drawn as waypoints: links of a chain, not possessions. */
const WAYPOINTS = new Set(["holding", "group"]);

/**
 * Whether a category makes a node a waypoint: a holding or a group, a link
 * of a chain rather than a possession, which adds no level (`levelsOf`).
 *
 * @param {string | null} category
 * @returns {boolean}
 */
export function isWaypoint(category) {
  return WAYPOINTS.has(category);
}

/**
 * How many possessions each node owns at any depth, any share: the distinct
 * things below it along `owns` edges, through holdings and through other
 * possessions, that `isPossession` counts.
 *
 * @template {string | number} T
 * @param {ReadonlyArray<{ from: T, to: T, kind: string }>} edges
 * @param {(id: T) => boolean} isPossession
 * @returns {Map<T, number>} Only the nodes that own something.
 */
export function holdingsOf(edges, isPossession) {
  /** @type {Map<T, T[]>} */
  const owned = new Map();
  for (const edge of edges) {
    if (edge.kind !== "owns") continue;
    if (!owned.has(edge.from)) owned.set(edge.from, []);
    owned.get(edge.from).push(edge.to);
  }
  /** @type {Map<T, number>} */
  const counts = new Map();
  for (const top of owned.keys()) {
    const seen = new Set([top]);
    const pending = [top];
    let count = 0;
    while (pending.length > 0) {
      for (const below of owned.get(pending.pop()) ?? []) {
        if (seen.has(below)) continue;
        seen.add(below);
        pending.push(below);
        if (isPossession(below)) count++;
      }
    }
    counts.set(top, count);
  }
  return counts;
}

/**
 * The swatches a node is painted with, in the legend's order, with its
 * words. A swatch names the CSS custom property `--swatch-<code>`, defined
 * for both themes. Eight categories have a hue of their own, the most
 * frequent on the real map (2026-12-06), in the order of a palette checked
 * for colour blindness and contrast (the `dataviz` skill's validator); a
 * ninth hue would be told apart from none, so the other categories, and a
 * node with none yet, share `other`.
 *
 * @type {Readonly<Record<string, Readonly<{ label: string }>>>}
 */
export const SWATCHES = Object.freeze({
  fortune: Object.freeze({ label: "Fortune" }),
  media: Object.freeze({ label: "Médias" }),
  industry: Object.freeze({ label: "Industrie et services" }),
  retail: Object.freeze({ label: "Distribution" }),
  art: Object.freeze({ label: "Art et fondations" }),
  prestige: Object.freeze({ label: "Immobilier et prestige" }),
  food: Object.freeze({ label: "Agroalimentaire" }),
  luxury: Object.freeze({ label: "Luxe et mode" }),
  wine: Object.freeze({ label: "Vins et spiritueux" }),
  other: Object.freeze({ label: "Autre, ou pas encore classé" }),
  waypoint: Object.freeze({ label: "Holding ou groupe" }),
});

/**
 * The swatch of a node (`SWATCHES`).
 *
 * @param {{ fortune: boolean, category: string | null }} node
 * @returns {keyof typeof SWATCHES}
 */
export function swatchOf(node) {
  if (node.fortune) return "fortune";
  if (WAYPOINTS.has(node.category)) return "waypoint";
  if (isCategory(node.category) && Object.hasOwn(SWATCHES, node.category)) {
    return node.category;
  }
  return "other";
}

/**
 * How big each node is drawn. A fortune grows with what it is worth when
 * every fortune has an estimate in euros, and otherwise with how many
 * possessions it has: a scale only some fortunes have would compare amounts
 * with counts. Any other node but a waypoint grows with how many
 * possessions it holds at any depth (`holdingsOf`), which every node has,
 * until the companies have figures of their own (P14). Area, not radius,
 * follows the measure.
 *
 * @param {ReadonlyArray<{ category: string | null, holds?: number,
 *   fortune: { amount_eur: number | null, possessions: number } | null }>} nodes
 * @returns {number[]} Each node's radius, in the order given.
 */
export function radiiOf(nodes) {
  const fortunes = nodes.flatMap((node) =>
    node.fortune ? [node.fortune] : [],
  );
  const byAmount = fortunes.every((fortune) => fortune.amount_eur > 0);
  const measure = (fortune) =>
    byAmount ? fortune.amount_eur : fortune.possessions;
  const largest = Math.max(0, ...fortunes.map(measure));
  const most = Math.max(
    0,
    ...nodes.map((node) =>
      node.fortune || WAYPOINTS.has(node.category) ? 0 : (node.holds ?? 0),
    ),
  );
  const grow = (min, max, part) =>
    part > 0 ? min + (max - min) * Math.sqrt(part) : min;
  return nodes.map((node) => {
    if (node.fortune) {
      return grow(
        RADII.fortuneMin,
        RADII.fortuneMax,
        largest && measure(node.fortune) / largest,
      );
    }
    if (WAYPOINTS.has(node.category)) return RADII.waypoint;
    return grow(RADII.node, RADII.nodeMax, most && (node.holds ?? 0) / most);
  });
}

/**
 * When a disc shows its image (docs/DESIGN.md § The map), or its initials
 * when it has none, by its radius on screen in pixels: from `from`, fading
 * in until whole at `whole`. Smaller, a picture is a smudge and two letters
 * cannot be read. The page asks for an image only once its disc is shown,
 * on screen and this large, so a far view downloads none. Set by eye.
 */
export const PICTURES = Object.freeze({ from: 10, whole: 16 });

/**
 * How visible a disc's image or initials are (`PICTURES`): 0 hidden, 1
 * whole, between the two while they fade in.
 *
 * @param {number} r The disc's radius, in units of the layout.
 * @param {number} k The zoom, in screen pixels per unit of the layout.
 * @returns {number}
 */
export function pictureOf(r, k) {
  const part = (r * k - PICTURES.from) / (PICTURES.whole - PICTURES.from);
  return Math.min(1, Math.max(0, part));
}

/** Words a name's initials skip: articles, and what only says the kind. */
const UNINITIALLED = new Set([
  "le",
  "la",
  "les",
  "l",
  "de",
  "du",
  "des",
  "d",
  "et",
  "en",
  "au",
  "aux",
  "the",
  "of",
  "and",
  "famille",
  "groupe",
  "group",
  "société",
]);

/**
 * The initials a disc without an image shows: the first letters of the
 * first two words that matter (« Le Monde » M, « Famille Mulliez » M,
 * « Fondation Louis Vuitton » FL), or an acronym's first two (« TF1 »
 * TF); what is in brackets is left out.
 *
 * @param {string} label
 * @returns {string} One or two characters, upper case; empty for a name
 *   with no letter or digit.
 */
export function initialsOf(label) {
  const words = label
    .replace(/\([^)]*\)/g, " ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const kept = words.filter((word) => !UNINITIALLED.has(word.toLowerCase()));
  const chosen = kept.length > 0 ? kept : words;
  if (chosen.length === 0) return "";
  if (chosen.length === 1) {
    const [word] = chosen;
    const acronym = /^[\p{Lu}\p{N}]{2,}$/u.test(word);
    return Array.from(word)
      .slice(0, acronym ? 2 : 1)
      .join("")
      .toUpperCase();
  }
  return chosen
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join("")
    .toUpperCase();
}

/**
 * The links between fortunes: two fortunes whose constellations share a
 * node (a possession, a relative) that the lines drawn do not already lead
 * up to both, with the nodes that carry the link, in the order given. A node
 * the lines lead up from to each of the two (a daughter married to the
 * other, a company both hold, even through holdings) already shows the tie:
 * it carries no link. The walk up is the one that gives a node its fortunes
 * (`fortunesOf`, every kind of line).
 *
 * @param {ReadonlyArray<{ ref: string, fortune: boolean,
 *   fortunes: ReadonlyArray<string> }>} nodes
 * @param {Iterable<{ from: string, to: string, kind: string,
 *   controls?: boolean }>} [edges] The lines drawn.
 * @returns {Array<{ key: string, from: string, to: string,
 *   carriers: string[] }>} Keyed `from|to`, `from` before `to`.
 */
export function fortuneLinksOf(nodes, edges = []) {
  const lines = [...edges];
  const isFortune = new Set(
    nodes.filter((node) => node.fortune).map((node) => node.ref),
  );
  /** @type {Map<string, { key: string, from: string, to: string,
   *   carriers: string[] }>} */
  const links = new Map();
  for (const node of nodes) {
    if (node.fortune) continue;
    const homes = [...new Set(node.fortunes)].sort();
    if (homes.length < 2) continue;
    const shown = fortunesOf(node.ref, lines, (ref) => isFortune.has(ref), {
      linked: true,
    });
    for (let i = 0; i < homes.length; i++) {
      for (let j = i + 1; j < homes.length; j++) {
        if (shown.has(homes[i]) && shown.has(homes[j])) continue;
        const key = `${homes[i]}|${homes[j]}`;
        if (!links.has(key)) {
          links.set(key, { key, from: homes[i], to: homes[j], carriers: [] });
        }
        links.get(key).carriers.push(node.ref);
      }
    }
  }
  return [...links.values()];
}

/**
 * The order in which labels claim their room: fortunes first, then the
 * larger node, then the shallower, then by name.
 *
 * @param {{ fortune: boolean, r: number, level: number, label: string }} a
 * @param {{ fortune: boolean, r: number, level: number, label: string }} b
 * @returns {number}
 */
export function byImportance(a, b) {
  return (
    Number(b.fortune) - Number(a.fortune) ||
    b.r - a.r ||
    a.level - b.level ||
    a.label.localeCompare(b.label, "fr")
  );
}

/**
 * A box on screen, in pixels, `x` and `y` its top left corner.
 *
 * @typedef {{ x: number, y: number, w: number, h: number }} Box
 */

/**
 * Where to put the labels so that none overlaps another or an obstacle (the
 * discs shown): each label, in the order given (the most important first),
 * takes the first of its places that overlaps nothing taken before it, and
 * is left out when none is free. A label thus moves with what is shown
 * around it.
 *
 * @param {Iterable<{ key: string, options: ReadonlyArray<Box> }>} labels
 *   Each with its places, the preferred first.
 * @param {{ obstacles?: Iterable<Box>, cell?: number }} [settings]
 *   `cell` is the side of the grid the boxes are filed in.
 * @returns {Map<string, Box>} The place each label kept, by key.
 */
export function placeLabels(labels, { obstacles = [], cell = 64 } = {}) {
  /** @type {Map<string, Box[]>} */
  const grid = new Map();
  const cellsOf = (box) => {
    const cells = [];
    for (let i = Math.floor(box.x / cell); i * cell < box.x + box.w; i++) {
      for (let j = Math.floor(box.y / cell); j * cell < box.y + box.h; j++) {
        cells.push(`${i},${j}`);
      }
    }
    return cells;
  };
  const free = (box) =>
    !cellsOf(box).some((name) =>
      (grid.get(name) ?? []).some(
        (other) =>
          box.x < other.x + other.w &&
          other.x < box.x + box.w &&
          box.y < other.y + other.h &&
          other.y < box.y + box.h,
      ),
    );
  const take = (box) => {
    for (const name of cellsOf(box)) {
      if (!grid.has(name)) grid.set(name, []);
      grid.get(name).push(box);
    }
  };
  for (const box of obstacles) take(box);
  /** @type {Map<string, Box>} */
  const kept = new Map();
  for (const { key, options } of labels) {
    const place = options.find(free);
    if (!place) continue;
    kept.set(key, place);
    take(place);
  }
  return kept;
}

/**
 * How much the curves bend (a control point's distance from the chord, in
 * chord lengths). The first edge between two nodes is straight, as the
 * layout measured it: in a fan of many leaves, lines bent the same way cut
 * across each other. Each other edge between the same pair bends `step`
 * further, so none overlaps another; a line between two fortunes bends by
 * `link`, so it is not taken for an edge.
 */
export const BEND = Object.freeze({ first: 0, step: 0.16, link: 0.12 });

/**
 * How much each edge bends (`BEND`), keyed by `edgeKey`: the edges between
 * the same two nodes, whichever way they point, each bend further, all to
 * the same side as seen from the pair's first node.
 *
 * @param {Iterable<{ from: string, to: string, kind: string }>} edges
 * @returns {Map<string, number>}
 */
export function bendsOf(edges) {
  /** @type {Map<string, number>} */
  const seen = new Map();
  /** @type {Map<string, number>} */
  const bends = new Map();
  for (const edge of edges) {
    const forward = edge.from < edge.to;
    const pairKey = forward
      ? `${edge.from}|${edge.to}`
      : `${edge.to}|${edge.from}`;
    const index = seen.get(pairKey) ?? 0;
    seen.set(pairKey, index + 1);
    const bend = BEND.first + BEND.step * index;
    bends.set(edgeKey(edge), forward ? bend : -bend);
  }
  return bends;
}

/**
 * The quadratic Bézier curve of an edge, from rim to rim so an arrow's tip
 * touches the node it points at, and the point halfway along it (where its
 * share is written).
 *
 * @param {{ x: number, y: number, r: number }} from
 * @param {{ x: number, y: number, r: number }} to
 * @param {number} bend Its control point's distance from the chord, in chord
 *   lengths, to the left of the way from `from` to `to`.
 * @returns {{ d: string, mid: { x: number, y: number } }} `d` as an SVG
 *   path's.
 */
export function curveOf(from, to, bend) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const control = {
    x: (from.x + to.x) / 2 + dy * bend,
    y: (from.y + to.y) / 2 - dx * bend,
  };
  const toward = (a, b, distance) => {
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return {
      x: a.x + ((b.x - a.x) / length) * distance,
      y: a.y + ((b.y - a.y) / length) * distance,
    };
  };
  const start = toward(from, control, from.r);
  const end = toward(to, control, to.r + 1);
  const round = (value) => Math.round(value * 10) / 10;
  const point = (p) => `${round(p.x)} ${round(p.y)}`;
  return {
    d: `M${point(start)} Q${point(control)} ${point(end)}`,
    mid: {
      x: round((start.x + 2 * control.x + end.x) / 4),
      y: round((start.y + 2 * control.y + end.y) / 4),
    },
  };
}

/**
 * The sites a fact's sources are on, each once, in the sources' order.
 *
 * @param {ReadonlyArray<{ url: string }>} sources
 * @returns {string[]}
 */
export function sitesOf(sources) {
  const sites = sources.map((source) => sourceSite(source.url));
  return [...new Set(sites.filter((site) => site != null))];
}

/**
 * The sites the edges cite as sources, each with how many edges it backs,
 * the most cited first.
 *
 * @param {Iterable<{ sites: ReadonlyArray<string> }>} edges
 * @returns {Array<{ site: string, count: number }>}
 */
export function sourcesOf(edges) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const edge of edges) {
    for (const site of edge.sites) {
      counts.set(site, (counts.get(site) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([site, count]) => ({ site, count }))
    .sort((a, b) => b.count - a.count || a.site.localeCompare(b.site));
}
