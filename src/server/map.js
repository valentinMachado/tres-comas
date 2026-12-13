import { isPossessionCategory } from "../shared/categories.js";
import { isOwned, previewOf } from "../shared/find.js";
import { placesOf } from "../shared/layout.js";
import { holdingsOf, isWaypoint, radiiOf, sitesOf } from "../shared/map.js";
import { fortunesOf, levelsOf } from "../shared/ownership.js";
import { sourcedValue } from "../shared/sources.js";
import { createGraphReader, imageOf, sourcedEdge } from "./graph.js";

/**
 * The map (docs/DESIGN.md; contract in docs/API.md): the whole graph the
 * database shows of the fortunes, laid out once, and the detail of a node or
 * an edge. Only the showable edges still current are sent, minority shares
 * and board seats included: the quiz asks only about control, the map shows
 * every confirmed link. A candidate edge never leaves.
 *
 * A fortune's constellation is everything the linked walk
 * (`fortunesOf(…, { linked: true })`) leads up to it from: what it owns at
 * any depth and any share, its members and relatives, the companies their
 * board seats link it to. It is the walk the quiz uses, read the other way,
 * so the two never disagree on what belongs to whom. The map is every
 * constellation together, a node shared by two fortunes once.
 *
 * The places are read from the database, where `npm run layout` stored
 * them (`placesOf` fills what it has not placed), so every visitor gets the
 * same map. The graph is read again only when the database changed
 * (SQLite's `data_version`, which moves when another connection commits).
 */

/**
 * A fortune's facts, in a node's detail.
 *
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
 * A node's detail, for the panel.
 *
 * @typedef {object} NodeDetail
 * @property {string} ref
 * @property {string} label
 * @property {string} kind
 * @property {string | null} category
 * @property {string | null} description In full: the map masks nothing.
 * @property {import("./graph.js").Image | null} image
 * @property {MapFortune | null} fortune
 * @property {import("./graph.js").Figure[]} figures Its confirmed figures,
 *   in the order of `MEASURES`, the latest period of each first.
 */

/**
 * An edge's detail, for the panel.
 *
 * @typedef {object} EdgeDetail
 * @property {string} from
 * @property {string} to
 * @property {string} kind
 * @property {number | null} share_pct
 * @property {boolean} controls
 * @property {string | null} start_on
 * @property {{ amount: number, currency: string } | null} price What the
 *   holder paid, when a source states it.
 * @property {import("../shared/sources.js").Source[]} sources
 */

/**
 * The map's graph as the database shows it, without places: what the
 * server sends and what `npm run layout` lays out (src/layout/).
 *
 * @param {import("node:sqlite").DatabaseSync} db
 */
export function createMapReader(db) {
  const readGraph = createGraphReader(db);
  const estimatesQuery = db.prepare(
    `SELECT id, fortune_id, ranking, year, amount_eur, amount_usd, rank
     FROM fortune_estimate
     ORDER BY year DESC, amount_eur IS NULL, amount_usd IS NULL, ranking`,
  );

  /** The graph, each node's fortunes, the estimates, the nodes and edges. */
  return function read() {
    const graph = readGraph();
    const edges = graph.edges.filter((edge) => edge.showable);
    const refOf = (id) => graph.entities.get(id).ref;

    /** @type {Map<number, number[]>} The fortunes each node belongs to. */
    const homes = new Map([...graph.fortunes.keys()].map((f) => [f, [f]]));
    for (const id of new Set(edges.flatMap((edge) => [edge.from, edge.to]))) {
      if (graph.isFortune(id)) continue;
      const reached = fortunesOf(id, edges, graph.isFortune, { linked: true });
      if (reached.size > 0) homes.set(id, [...reached.keys()]);
    }
    const shown = edges.filter(
      (edge) => homes.has(edge.from) && homes.has(edge.to),
    );

    /** @type {Map<number, number>} */
    const possessions = new Map([...graph.fortunes.keys()].map((f) => [f, 0]));
    for (const [id, fortunes] of homes) {
      if (graph.isFortune(id)) continue;
      if (!isPossessionCategory(graph.entities.get(id).category)) continue;
      for (const f of fortunes) possessions.set(f, possessions.get(f) + 1);
    }

    /** @type {Map<number, MapFortune["estimate"]>} */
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

    const categoryOf = (id) => graph.entities.get(id).category;
    const holds = holdingsOf(shown, (id) =>
      isPossessionCategory(categoryOf(id)),
    );
    const levels = levelsOf(shown, graph.isFortune, (id) =>
      isWaypoint(categoryOf(id)),
    );
    // A node the downward walk misses still shows, below the others.
    const deepest = Math.max(0, ...levels.values()) + 1;
    const ids = [...homes.keys()];
    const radii = radiiOf(
      ids.map((id) => ({
        category: categoryOf(id),
        holds: holds.get(id) ?? 0,
        fortune: graph.isFortune(id)
          ? {
              amount_eur: estimates.get(id)?.amount_eur ?? null,
              possessions: possessions.get(id),
            }
          : null,
      })),
    );
    const mapEdges = shown.map((edge) => {
      const { kind, share_pct, controls, sources } = sourcedEdge(edge);
      return {
        from: refOf(edge.from),
        to: refOf(edge.to),
        kind,
        share_pct,
        controls,
        sites: sitesOf(sources),
      };
    });
    const nodes = ids.map((id, i) => {
      const entity = graph.entities.get(id);
      return {
        ref: entity.ref,
        label: entity.label,
        category: entity.category,
        fortune: graph.isFortune(id),
        fortunes: homes.get(id).map(refOf),
        level: graph.isFortune(id) ? 0 : (levels.get(id) ?? deepest),
        r: Math.round(radii[i] * 10) / 10,
        image: discImageOf(graph, id),
      };
    });
    return {
      graph,
      shown,
      possessions,
      estimates,
      nodes,
      edges: mapEdges,
      idOf: new Map(ids.map((id) => [refOf(id), id])),
    };
  };
}

/**
 * The map over a database: its graph with the places `npm run layout`
 * stored (`placesOf`).
 *
 * @param {import("node:sqlite").DatabaseSync} db Opened read-only.
 */
export function createMap(db) {
  const read = createMapReader(db);
  const placesQuery = db.prepare(
    "SELECT coalesce(qid, slug) AS ref, x, y FROM place JOIN entity ON entity.id = entity_id",
  );
  const versionQuery = db.prepare("PRAGMA data_version");
  /** @type {(ReturnType<typeof build> & { version: number }) | null} */
  let cache = null;

  /** The map as the database is now, built again only when it changed. */
  function current() {
    const { data_version: version } = versionQuery.get();
    if (cache?.version !== version) cache = { version, ...build() };
    return cache;
  }

  /** The graph, each node's fortunes, the estimates, and the placed map. */
  function build() {
    const { nodes, edges, ...rest } = read();
    const stored = new Map(
      placesQuery.all().map(({ ref, x, y }) => [ref, { x, y }]),
    );
    const places = placesOf(nodes, edges, stored);
    const placed = nodes.map((node) => ({
      ...node,
      ...(places.get(node.ref) ?? { x: null, y: null }),
    }));
    return {
      ...rest,
      byRef: new Map(placed.map((node) => [node.ref, node])),
      payload: { nodes: placed, edges },
    };
  }

  return {
    /**
     * The whole map: every node with its place and radius, fortunes first in
     * the order of their labels, and every edge between them.
     *
     * @returns {{ nodes: import("../shared/map.js").MapNode[],
     *   edges: import("../shared/map.js").MapEdge[] }}
     */
    graph() {
      return current().payload;
    },

    /**
     * A node's detail, or null when the map does not show it.
     *
     * @param {string} ref
     * @returns {NodeDetail | null}
     */
    node(ref) {
      const data = current();
      const id = data.idOf.get(ref);
      if (id === undefined) return null;
      const entity = data.graph.entities.get(id);
      const fortune = data.graph.fortunes.get(id);
      return {
        ref: entity.ref,
        label: entity.label,
        kind: entity.kind,
        category: entity.category,
        description: entity.description,
        image: imageOf(data.graph, id),
        fortune: fortune
          ? {
              label: fortune.label,
              foreign: fortune.is_foreign === 1,
              possessions: data.possessions.get(id),
              estimate: data.estimates.get(id) ?? null,
              sources: fortune.sources,
            }
          : null,
        figures: data.graph.figures.get(id) ?? [],
      };
    },

    /**
     * What a node's page says of it when shared (`previewOf`: « Qui
     * possède Le Monde ? »), or null when the map does not show it.
     *
     * @param {string} ref
     * @returns {ReturnType<typeof previewOf> | null}
     */
    preview(ref) {
      const { byRef, payload } = current();
      const node = byRef.get(ref);
      if (!node) return null;
      return previewOf(node, {
        labelOf: (fortune) => byRef.get(fortune)?.label,
        owned: isOwned(ref, payload.edges),
      });
    },

    /**
     * An edge's detail, or null when the map does not show it.
     *
     * @param {{ from: string, to: string, kind: string }} key
     * @returns {EdgeDetail | null}
     */
    edge({ from, to, kind }) {
      const data = current();
      const ends = [data.idOf.get(from), data.idOf.get(to)];
      const edge = data.shown.find(
        (e) => e.from === ends[0] && e.to === ends[1] && e.kind === kind,
      );
      return edge ? { from, to, ...sourcedEdge(edge) } : null;
    },
  };
}

/**
 * The image a node's disc shows (`imageOf`), without its credit, which the
 * panel gives with the node's detail.
 *
 * @param {import("./graph.js").Graph} graph
 * @param {number} id
 * @returns {{ url: string, kind: string } | null}
 */
function discImageOf(graph, id) {
  const image = imageOf(graph, id);
  return image && { url: image.url, kind: image.kind };
}
