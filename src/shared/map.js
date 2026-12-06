import { isCategory } from "./categories.js";
import { EDGE_KINDS } from "./edge-kinds.js";
import { createLayout, seededRandom } from "./forces.js";
import { sourceSite } from "./format.js";

/**
 * The map (docs/DESIGN.md § The map), as both sides need it: how a line is
 * drawn, how big a node is, where every node sits, the curve of an edge,
 * and which sites the edges cite. The server lays the map out once per
 * graph (`layoutMap`) and sends the positions; the page draws them. Pure, so
 * it is tested without a browser.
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
 * @property {number} x
 * @property {number} y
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
 * When each level of the map shows (docs/DESIGN.md § The map), by the zoom
 * in screen pixels per unit of the layout: level `i` starts to fade in at
 * `at[i]` and is whole `fade` times closer; a level past the table takes
 * the last threshold. Level 0, the fortunes, always shows. Set by eye on
 * the real map.
 */
export const REVEAL = Object.freeze({
  at: Object.freeze([0, 0.7, 1.2, 2, 3, 4.5]),
  fade: 1.6,
});

/**
 * How visible a level is at a zoom (`REVEAL`): 0 hidden, 1 whole, between
 * the two while it fades in.
 *
 * @param {number} level
 * @param {number} k The zoom, in screen pixels per unit of the layout.
 * @returns {number}
 */
export function revealOf(level, k) {
  const at = REVEAL.at[Math.min(level, REVEAL.at.length - 1)];
  if (at <= 0) return 1;
  const part = Math.log(k / at) / Math.log(REVEAL.fade);
  return Math.min(1, Math.max(0, part));
}

/**
 * The zoom from which a level shows whole (`REVEAL`), so a node searched
 * for is seen among its own.
 *
 * @param {number} level
 * @returns {number} In screen pixels per unit of the layout.
 */
export function wholeAt(level) {
  return REVEAL.at[Math.min(level, REVEAL.at.length - 1)] * REVEAL.fade;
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
 * The links between fortunes seen from afar: two fortunes whose
 * constellations share a node (a possession, a relative), with the nodes
 * that carry the link, in the order given, and the lowest level among them,
 * from which the zoom shows them and the link fades out.
 *
 * @param {ReadonlyArray<{ ref: string, fortune: boolean,
 *   fortunes: ReadonlyArray<string>, level?: number }>} nodes
 * @returns {Array<{ key: string, from: string, to: string, carriers: string[],
 *   level: number }>} Keyed `from|to`, `from` before `to`.
 */
export function fortuneLinksOf(nodes) {
  /** @type {Map<string, { key: string, from: string, to: string,
   *   carriers: string[], level: number }>} */
  const links = new Map();
  for (const node of nodes) {
    if (node.fortune) continue;
    const homes = [...new Set(node.fortunes)].sort();
    for (let i = 0; i < homes.length; i++) {
      for (let j = i + 1; j < homes.length; j++) {
        const key = `${homes[i]}|${homes[j]}`;
        if (!links.has(key)) {
          links.set(key, {
            key,
            from: homes[i],
            to: homes[j],
            carriers: [],
            level: Infinity,
          });
        }
        const link = links.get(key);
        link.carriers.push(node.ref);
        link.level = Math.min(link.level, node.level ?? 1);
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
 * The layout's settings.
 *
 * - `seed`: the seed of its randomness, so a graph always lands the same.
 * - `spread`: how far a constellation reaches, per square root of its
 *   nodes, which spaces the fortunes in the first step.
 * - `charge`: how hard nodes repel in the second step, weaker than
 *   `FORCES.charge` so that ~900 nodes keep their edges near their length.
 * - `ticks`: the most ticks either step runs.
 */
export const LAYOUT = Object.freeze({
  seed: 1,
  spread: 22,
  charge: 30,
  ticks: 600,
});

/**
 * Where every node of the map sits, in two steps (management/
 * design-visualisation.md § La disposition). First the fortunes alone, each
 * as wide as its constellation, two fortunes that share a node or an edge
 * held together; then every node, the fortunes fixed where the first step
 * left them, each other node starting among its fortunes and pulled by its
 * edges. The same graph and seed give the same places.
 *
 * @param {ReadonlyArray<{ id: string, r: number, fortune: boolean,
 *   fortunes: ReadonlyArray<string> }>} nodes
 * @param {ReadonlyArray<{ from: string, to: string, kind: string,
 *   controls?: boolean }>} edges Edges to an unknown node are ignored.
 * @param {{ seed?: number }} [options]
 * @returns {Map<string, { x: number, y: number }>} Rounded to a tenth.
 */
export function layoutMap(nodes, edges, { seed = LAYOUT.seed } = {}) {
  const random = seededRandom(seed);
  const known = new Map(nodes.map((node) => [node.id, node]));
  const fortunes = nodes.filter((node) => node.fortune);

  /** @type {Map<string, number>} */
  const size = new Map(fortunes.map((f) => [f.id, 0]));
  /** @type {Map<string, [string, string]>} */
  const pairs = new Map();
  const pair = (a, b) => {
    if (a === b || !size.has(a) || !size.has(b)) return;
    const ends = /** @type {[string, string]} */ ([a, b].sort());
    pairs.set(ends.join("|"), ends);
  };
  for (const node of nodes) {
    for (const f of node.fortunes) {
      if (size.has(f)) size.set(f, size.get(f) + 1);
    }
  }
  const linked = fortuneLinksOf(
    nodes.map((node) => ({ ...node, ref: node.id })),
  );
  for (const link of linked) pair(link.from, link.to);
  for (const edge of edges) {
    for (const a of known.get(edge.from)?.fortunes ?? []) {
      for (const b of known.get(edge.to)?.fortunes ?? []) pair(a, b);
    }
  }

  const reach = (id) => LAYOUT.spread * Math.sqrt(size.get(id) + 1);
  const sky = createLayout({ random });
  sky.set(
    fortunes.map((f) => ({ id: f.id, r: reach(f.id) })),
    [...pairs.values()].map(([a, b]) => ({
      source: a,
      target: b,
      length: reach(a) + reach(b),
    })),
  );
  sky.settle(LAYOUT.ticks);

  const ground = createLayout({ random, gravity: 0, charge: LAYOUT.charge });
  ground.set(
    nodes.map((node) => {
      if (node.fortune) {
        const { x, y } = sky.get(node.id);
        return { id: node.id, r: node.r, x, y, fixed: true };
      }
      const homes = node.fortunes.map((f) => sky.get(f)).filter(Boolean);
      if (homes.length === 0) return { id: node.id, r: node.r };
      const angle = random() * 2 * Math.PI;
      const distance = random() * reach(node.fortunes[0]);
      return {
        id: node.id,
        r: node.r,
        x: average(homes, "x") + Math.cos(angle) * distance,
        y: average(homes, "y") + Math.sin(angle) * distance,
      };
    }),
    edges.map((edge) => ({
      source: edge.from,
      target: edge.to,
      length: STROKES[strokeOf(edge)].length,
    })),
  );
  ground.settle(LAYOUT.ticks);

  const round = (value) => Math.round(value * 10) / 10;
  return new Map(
    [...ground.nodes()].map((body) => [
      body.id,
      { x: round(body.x), y: round(body.y) },
    ]),
  );
}

/**
 * The mean of a field over points.
 *
 * @param {ReadonlyArray<Record<string, number>>} points
 * @param {string} field
 */
function average(points, field) {
  return points.reduce((sum, point) => sum + point[field], 0) / points.length;
}

/**
 * How much the curves bend: the first edge between two nodes by `first`
 * (its control point's distance from the chord, in chord lengths), each
 * other edge between the same pair `step` further, so none overlaps another.
 */
export const BEND = Object.freeze({ first: 0.12, step: 0.16 });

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
