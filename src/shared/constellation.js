import { EDGE_KINDS } from "./edge-kinds.js";
import { sourceSite } from "./format.js";

/**
 * The mindmap of « Les coulisses » as the page draws it, from what
 * `/api/constellation` sends (docs/API.md): which nodes and edges are on
 * screen once some fortunes are unfolded, how a line is drawn, how big a
 * fortune is, and which sources the visible edges cite. Pure, so it is
 * tested without a browser.
 */

/**
 * A node as `/api/constellation` sends it: an entity, with its fortune when
 * it is one.
 *
 * @typedef {object} MapNode
 * @property {string} ref
 * @property {string} label
 * @property {string} kind
 * @property {string | null} category
 * @property {string | null} description
 * @property {object | null} image
 * @property {{ label: string, foreign: boolean, possessions: number,
 *   estimate: { amount_eur: number | null } | null } | null} fortune
 */

/**
 * An edge as `/api/constellation/fortune` sends it.
 *
 * @typedef {object} MapEdge
 * @property {string} from
 * @property {string} to
 * @property {string} kind
 * @property {number | null} share_pct
 * @property {boolean} controls
 * @property {string | null} start_on
 * @property {import("./sources.js").Source[]} sources
 */

/**
 * How a line is drawn, by what the edge means, with the legend's words
 * (French, read by players) and the length the layout gives it. The CSS
 * names the style `stroke-<code>`.
 *
 * @type {Readonly<Record<string, Readonly<{ label: string, length: number }>>>}
 */
export const STROKES = Object.freeze({
  control: Object.freeze({ label: "contrôle", length: 70 }),
  minority: Object.freeze({
    label: "participation minoritaire",
    length: 110,
  }),
  family: Object.freeze({ label: "famille", length: 60 }),
  board: Object.freeze({ label: "siège au conseil", length: 110 }),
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
 * The key an edge is known by on screen: its ends and kind, as the database
 * keys it.
 *
 * @param {{ from: string, to: string, kind: string }} edge
 * @returns {string}
 */
export function edgeKey(edge) {
  return `${edge.from}|${edge.to}|${edge.kind}`;
}

/**
 * What is on screen: every fortune of the overview, and the nodes and edges
 * of each fortune unfolded. A node or an edge two unfolded fortunes share is
 * there once, which is how a possession shared by two fortunes links their
 * constellations.
 *
 * @param {MapNode[]} overview The fortunes, from `/api/constellation`.
 * @param {Iterable<{ nodes: MapNode[], edges: MapEdge[] }>} unfolded The
 *   subgraphs of the fortunes unfolded.
 * @returns {{ nodes: Map<string, MapNode>, edges: Map<string, MapEdge> }}
 */
export function visibleGraph(overview, unfolded) {
  const nodes = new Map(overview.map((node) => [node.ref, node]));
  const edges = new Map();
  for (const graph of unfolded) {
    for (const node of graph.nodes) {
      if (!nodes.has(node.ref)) nodes.set(node.ref, node);
    }
    for (const edge of graph.edges) {
      if (nodes.has(edge.from) && nodes.has(edge.to)) {
        edges.set(edgeKey(edge), edge);
      }
    }
  }
  return { nodes, edges };
}

/** The radii of nodes, in the layout's units. */
export const RADII = Object.freeze({
  node: 8,
  fortuneMin: 16,
  fortuneMax: 40,
});

/**
 * How big each node is drawn. A fortune grows with what it is worth when
 * every fortune has an estimate, and otherwise with how many possessions the
 * database shows of it: a scale only some fortunes have would compare
 * amounts with counts. Area, not radius, follows the measure.
 *
 * @param {MapNode[]} overview The fortunes.
 * @returns {(node: MapNode) => number}
 */
export function radiusOf(overview) {
  const byAmount = overview.every(
    (node) => node.fortune?.estimate?.amount_eur > 0,
  );
  const measure = (node) =>
    byAmount
      ? node.fortune.estimate.amount_eur
      : (node.fortune?.possessions ?? 0);
  const largest = Math.max(0, ...overview.map(measure));
  const span = RADII.fortuneMax - RADII.fortuneMin;
  return (node) => {
    if (!node.fortune) return RADII.node;
    if (largest === 0) return RADII.fortuneMin;
    return RADII.fortuneMin + span * Math.sqrt(measure(node) / largest);
  };
}

/**
 * The sites an edge's sources are on, each once, in the sources' order.
 *
 * @param {MapEdge} edge
 * @returns {string[]}
 */
export function sitesOf(edge) {
  const sites = edge.sources.map((source) => sourceSite(source.url));
  return [...new Set(sites.filter((site) => site != null))];
}

/**
 * The sites the edges cite as sources, each with how many edges it backs,
 * the most cited first: an edge counts once for a site, however many of its
 * sources are on it.
 *
 * @param {Iterable<MapEdge>} edges
 * @returns {Array<{ site: string, count: number }>}
 */
export function sourcesOf(edges) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const edge of edges) {
    for (const site of sitesOf(edge)) {
      counts.set(site, (counts.get(site) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([site, count]) => ({ site, count }))
    .sort((a, b) => b.count - a.count || a.site.localeCompare(b.site));
}
