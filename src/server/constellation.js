import { isPossessionCategory } from "../shared/categories.js";
import { fortunesOf } from "../shared/ownership.js";
import { sourcedValue } from "../shared/sources.js";
import { createGraphReader, imageOf, sourcedEdge } from "./graph.js";

/**
 * « Les coulisses »: the graph of the fortunes and what they hold, for the
 * mindmap (management/design-donnees.md § « Mode exploration »; contract in
 * docs/API.md). Only the showable edges still current are sent, minority
 * shares and board seats included: the quiz asks only about control, the
 * mindmap shows every confirmed link. A candidate edge never leaves.
 *
 * A fortune's constellation is everything the linked walk
 * (`fortunesOf(…, { linked: true })`) leads up to it from: what it owns at
 * any depth and any share, its members and relatives, the companies their
 * board seats link it to. It is the walk the quiz uses, read the other way,
 * so the two never disagree on what belongs to whom.
 */

/**
 * A node of the mindmap: an entity, with its fortune when it is one.
 *
 * @typedef {object} MapNode
 * @property {string} ref
 * @property {string} label The entity's name.
 * @property {string} kind
 * @property {string | null} category
 * @property {string | null} description In full: the mindmap masks nothing.
 * @property {import("./graph.js").Image | null} image
 * @property {MapFortune | null} fortune
 */

/**
 * @typedef {object} MapFortune
 * @property {string} label The answer as the ranking words it.
 * @property {boolean} foreign
 * @property {number} possessions How many things with a category of
 *   possessions (`isPossessionCategory`) its constellation shows.
 * @property {{ ranking: string, year: number, amount_eur: number | null,
 *   amount_usd: number | null, rank: number | null,
 *   sources: import("../shared/sources.js").Source[] } | null} estimate Its
 *   latest estimate, when one was entered: of a year's rankings, one with an
 *   amount in euros first, then one in dollars, so a ranking that gives only
 *   a rank does not hide an amount another gives. A value no source
 *   establishes is null.
 * @property {import("../shared/sources.js").Source[]} sources Where its
 *   inclusion comes from.
 */

/**
 * @typedef {object} MapEdge
 * @property {string} from
 * @property {string} to
 * @property {string} kind
 * @property {number | null} share_pct
 * @property {boolean} controls
 * @property {string | null} start_on
 * @property {import("../shared/sources.js").Source[]} sources
 */

/**
 * The constellation over a database, read again on every call.
 *
 * @param {import("node:sqlite").DatabaseSync} db Opened read-only.
 */
export function createConstellation(db) {
  const readGraph = createGraphReader(db);
  const estimatesQuery = db.prepare(
    `SELECT id, fortune_id, ranking, year, amount_eur, amount_usd, rank
     FROM fortune_estimate
     ORDER BY year DESC, amount_eur IS NULL, amount_usd IS NULL, ranking`,
  );

  /** The graph as it is now, and each fortune's constellation. */
  function snapshot() {
    const graph = readGraph();
    const edges = graph.edges.filter((edge) => edge.showable);

    /** @type {Map<number, Set<number>>} */
    const members = new Map(
      [...graph.fortunes.keys()].map((f) => [f, new Set([f])]),
    );
    const ends = new Set(edges.flatMap((edge) => [edge.from, edge.to]));
    for (const id of ends) {
      const reached = fortunesOf(id, edges, graph.isFortune, { linked: true });
      for (const fortune of reached.keys()) members.get(fortune).add(id);
    }

    /** @type {Map<number, any>} */
    const estimates = new Map();
    for (const { id, fortune_id, ...estimate } of estimatesQuery.all()) {
      if (estimates.has(fortune_id)) continue;
      const sources = graph.estimateSources.get(id) ?? [];
      estimates.set(fortune_id, {
        ranking: estimate.ranking,
        year: estimate.year,
        amount_eur: sourcedValue(sources, "amount_eur", estimate.amount_eur),
        amount_usd: sourcedValue(sources, "amount_usd", estimate.amount_usd),
        rank: sourcedValue(sources, "rank", estimate.rank),
        sources,
      });
    }
    return { graph, edges, members, estimates };
  }

  /**
   * An entity as a node of the mindmap.
   *
   * @param {ReturnType<typeof snapshot>} data
   * @param {number} id
   * @returns {MapNode}
   */
  function nodeOf(data, id) {
    const { graph } = data;
    const entity = graph.entities.get(id);
    const fortune = graph.fortunes.get(id);
    return {
      ref: entity.ref,
      label: entity.label,
      kind: entity.kind,
      category: entity.category,
      description: entity.description,
      image: imageOf(graph, id),
      fortune: fortune
        ? {
            label: fortune.label,
            foreign: fortune.is_foreign === 1,
            possessions: [...data.members.get(id)].filter(
              (m) =>
                isPossessionCategory(graph.entities.get(m).category) &&
                !graph.isFortune(m),
            ).length,
            estimate: data.estimates.get(id) ?? null,
            sources: fortune.sources,
          }
        : null,
    };
  }

  return {
    /**
     * The starting view: every fortune, in the order of their labels.
     *
     * @returns {{ nodes: MapNode[] }}
     */
    overview() {
      const data = snapshot();
      return {
        nodes: [...data.graph.fortunes.keys()].map((f) => nodeOf(data, f)),
      };
    },

    /**
     * A fortune's constellation: its nodes, the fortune first, and the edges
     * touching them, an edge to another fortune included (a minority share,
     * a marriage), so the mindmap links the two. Null when the reference
     * names no fortune.
     *
     * @param {string} ref
     * @returns {{ fortune: string, nodes: MapNode[], edges: MapEdge[] } | null}
     */
    fortune(ref) {
      const data = snapshot();
      const { graph } = data;
      const id = [...graph.fortunes.keys()].find(
        (f) => graph.entities.get(f).ref === ref,
      );
      if (id === undefined) return null;
      const inside = data.members.get(id);
      const edges = data.edges.filter(
        (edge) =>
          (inside.has(edge.from) || inside.has(edge.to)) &&
          [edge.from, edge.to].every(
            (end) => inside.has(end) || graph.isFortune(end),
          ),
      );
      const ids = new Set([id, ...inside]);
      for (const edge of edges) ids.add(edge.from).add(edge.to);
      const refOf = (e) => graph.entities.get(e).ref;
      return {
        fortune: ref,
        nodes: [...ids].map((n) => nodeOf(data, n)),
        edges: edges.map((edge) => ({
          from: refOf(edge.from),
          to: refOf(edge.to),
          ...sourcedEdge(edge),
        })),
      };
    },
  };
}
