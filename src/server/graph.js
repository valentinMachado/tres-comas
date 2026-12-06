import {
  SERVABLE_IMAGE_SQL,
  SHOWABLE_EDGE_SQL,
  SHOWABLE_FIGURE_SQL,
} from "../db/showable.js";
import { IMAGE_KINDS } from "../shared/image-kinds.js";
import { MEASURES } from "../shared/measures.js";
import { sourcedValue } from "../shared/sources.js";

/**
 * The graph as the server reads it, for the quiz and the map
 * alike: one set of queries, so both see the same rows and only what may be
 * shown leaves either (`SHOWABLE_EDGE_SQL`, `SHOWABLE_FIGURE_SQL`,
 * `SERVABLE_IMAGE_SQL`).
 */

/**
 * A thumbnail with what its licence asks to show along with it.
 *
 * @typedef {object} Image
 * @property {string} url Where the server serves it.
 * @property {string} kind A code of `IMAGE_KINDS`.
 * @property {string} license
 * @property {string | null} author
 * @property {string} commons_url Its page on Commons, which carries the licence.
 */

/** @typedef {import("../shared/sources.js").Source} Source */

/**
 * A figure of an entity, confirmed and sourced.
 *
 * @typedef {object} Figure
 * @property {string} measure A code of `MEASURES`.
 * @property {string} period The year or day it stands for.
 * @property {number} amount
 * @property {string | null} currency
 * @property {Source[]} sources
 */

/**
 * The database's graph as it is now.
 *
 * @typedef {object} Graph
 * @property {Map<number, { id: number, ref: string, kind: string,
 *   category: string | null, label: string, description: string | null }>}
 *   entities By id.
 * @property {Map<number, { entity_id: number, label: string,
 *   is_foreign: number, sources: Source[] }>} fortunes By entity id, in the
 *   order of their labels.
 * @property {Array<{ id: number, from: number, to: number, kind: string,
 *   controls: number, share_pct: number | null, start_on: string | null,
 *   price_amount: number | null, price_currency: string | null,
 *   sources: Source[], showable: number }>} edges The current edges not
 *   rejected, candidates included (they keep a fortune from being a wrong
 *   answer), each saying whether it may be shown.
 * @property {Map<number, Source[]>} estimateSources The sources of each
 *   `fortune_estimate`, by its id.
 * @property {Map<number, Figure[]>} figures The showable figures, by entity
 *   id, in the order of `MEASURES`, the latest period of each first.
 * @property {Map<number, Map<string, { file: string, commons_url: string,
 *   license: string, author: string | null }>>} images The servable images,
 *   by entity id and kind.
 * @property {(id: number) => boolean} isFortune
 */

/**
 * Prepares the queries of the graph once, for a reader called on every
 * request (a crawl landing while the server runs is seen at the next one).
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @returns {() => Graph}
 */
export function createGraphReader(db) {
  const entitiesQuery = db.prepare(
    "SELECT id, coalesce(qid, slug) AS ref, kind, category, label, description FROM entity",
  );
  const fortunesQuery = db.prepare(
    "SELECT entity_id, label, is_foreign FROM fortune ORDER BY label",
  );
  // A rejected edge links nothing; an ended one no longer holds.
  const edgesQuery = db.prepare(
    `SELECT id, from_id AS "from", to_id AS "to", kind, controls, share_pct,
            start_on, price_amount, price_currency,
            (${SHOWABLE_EDGE_SQL}) AS showable
     FROM edge WHERE status <> 'rejected' AND end_on IS NULL ORDER BY id`,
  );
  const sourcesQuery = db.prepare(
    `SELECT edge_id, fortune_id, estimate_id, figure_id, url, title,
            published_on, checked_on, establishes
     FROM source ORDER BY position`,
  );
  const figuresQuery = db.prepare(
    `SELECT id, entity_id, measure, period, amount, currency FROM figure
     WHERE ${SHOWABLE_FIGURE_SQL} ORDER BY period DESC`,
  );
  const order = Object.keys(MEASURES);
  const imagesQuery = db.prepare(
    `SELECT entity_id, kind, file, commons_url, license, author FROM image
     WHERE ${SERVABLE_IMAGE_SQL}`,
  );

  return function read() {
    /** @type {Record<"edge_id" | "fortune_id" | "estimate_id" | "figure_id", Map<number, Source[]>>} */
    const sources = {
      edge_id: new Map(),
      fortune_id: new Map(),
      estimate_id: new Map(),
      figure_id: new Map(),
    };
    for (const row of sourcesQuery.all()) {
      const column = /** @type {const} */ ([
        "edge_id",
        "fortune_id",
        "estimate_id",
        "figure_id",
      ]).find((c) => row[c] != null);
      const list = sources[column].get(row[column]) ?? [];
      list.push({
        url: row.url,
        title: row.title,
        published_on: row.published_on,
        checked_on: row.checked_on,
        establishes: JSON.parse(row.establishes),
      });
      sources[column].set(row[column], list);
    }
    const fortunes = new Map(
      fortunesQuery
        .all()
        .map((f) => [
          f.entity_id,
          { ...f, sources: sources.fortune_id.get(f.entity_id) ?? [] },
        ]),
    );
    /** @type {Graph["figures"]} */
    const figures = new Map();
    for (const { id, entity_id, ...figure } of figuresQuery
      .all()
      .toSorted(
        (a, b) => order.indexOf(a.measure) - order.indexOf(b.measure),
      )) {
      if (!figures.has(entity_id)) figures.set(entity_id, []);
      figures
        .get(entity_id)
        .push({ ...figure, sources: sources.figure_id.get(id) ?? [] });
    }
    /** @type {Graph["images"]} */
    const images = new Map();
    for (const image of imagesQuery.all()) {
      if (!images.has(image.entity_id)) images.set(image.entity_id, new Map());
      images.get(image.entity_id).set(image.kind, image);
    }
    return /** @type {Graph} */ ({
      entities: new Map(entitiesQuery.all().map((e) => [e.id, e])),
      fortunes,
      edges: edgesQuery
        .all()
        .map((e) => ({ ...e, sources: sources.edge_id.get(e.id) ?? [] })),
      estimateSources: sources.estimate_id,
      figures,
      images,
      isFortune: (id) => fortunes.has(id),
    });
  };
}

/**
 * What a player may read of an edge: its kind, and each value with a source
 * that establishes it (a share kept from Wikidata is null), with its
 * sources. The quiz's chain and the map send it alike. A price goes with
 * its currency: it is null unless a source establishes the amount.
 *
 * @param {Graph["edges"][number]} edge
 * @returns {{ kind: string, share_pct: number | null, controls: boolean,
 *   start_on: string | null, price: { amount: number, currency: string } | null,
 *   sources: Source[] }}
 */
export function sourcedEdge(edge) {
  const { sources } = edge;
  const price = sourcedValue(sources, "price_amount", edge.price_amount);
  return {
    kind: edge.kind,
    share_pct: sourcedValue(sources, "share_pct", edge.share_pct),
    controls: sourcedValue(sources, "controls", edge.controls === 1) ?? false,
    start_on: sourcedValue(sources, "start_on", edge.start_on),
    price:
      price == null ? null : { amount: price, currency: edge.price_currency },
    sources,
  };
}

/**
 * The image to show of an entity: the first of `IMAGE_KINDS`' order among
 * the kinds allowed that it has, with its credit; null when none.
 *
 * @param {Graph} graph
 * @param {number} id
 * @param {ReadonlyArray<string>} [kinds] The kinds allowed; all by default.
 * @returns {Image | null}
 */
export function imageOf(graph, id, kinds = Object.keys(IMAGE_KINDS)) {
  const own = graph.images.get(id);
  const kind = Object.keys(IMAGE_KINDS).find(
    (k) => kinds.includes(k) && own?.has(k),
  );
  if (!kind) return null;
  const image = own.get(kind);
  return {
    url: `/images/${image.file}`,
    kind,
    license: image.license,
    author: image.author,
    commons_url: image.commons_url,
  };
}
