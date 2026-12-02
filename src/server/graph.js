import { SERVABLE_IMAGE_SQL, SHOWABLE_EDGE_SQL } from "../db/showable.js";
import { IMAGE_KINDS } from "../shared/image-kinds.js";

/**
 * The graph as the server reads it, for the quiz and the constellation
 * alike: one set of queries, so both see the same rows and only what may be
 * shown leaves either (`SHOWABLE_EDGE_SQL`, `SERVABLE_IMAGE_SQL`).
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

/**
 * The database's graph as it is now.
 *
 * @typedef {object} Graph
 * @property {Map<number, { id: number, ref: string, kind: string,
 *   category: string | null, label: string, description: string | null }>}
 *   entities By id.
 * @property {Map<number, { entity_id: number, label: string,
 *   is_foreign: number, source_url: string, checked_on: string }>} fortunes
 *   By entity id, in the order of their labels.
 * @property {Array<{ from: number, to: number, kind: string, controls: number,
 *   share_pct: number | null, start_on: string | null, source_url: string | null,
 *   checked_on: string | null, showable: number }>} edges The current edges
 *   not rejected, candidates included (they keep a fortune from being a wrong
 *   answer), each saying whether it may be shown.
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
    "SELECT entity_id, label, is_foreign, source_url, checked_on FROM fortune ORDER BY label",
  );
  // A rejected edge links nothing; an ended one no longer holds.
  const edgesQuery = db.prepare(
    `SELECT from_id AS "from", to_id AS "to", kind, controls, share_pct,
            start_on, source_url, checked_on, (${SHOWABLE_EDGE_SQL}) AS showable
     FROM edge WHERE status <> 'rejected' AND end_on IS NULL ORDER BY id`,
  );
  const imagesQuery = db.prepare(
    `SELECT entity_id, kind, file, commons_url, license, author FROM image
     WHERE ${SERVABLE_IMAGE_SQL}`,
  );

  return function read() {
    const fortunes = new Map(fortunesQuery.all().map((f) => [f.entity_id, f]));
    /** @type {Graph["images"]} */
    const images = new Map();
    for (const image of imagesQuery.all()) {
      if (!images.has(image.entity_id)) images.set(image.entity_id, new Map());
      images.get(image.entity_id).set(image.kind, image);
    }
    return /** @type {Graph} */ ({
      entities: new Map(entitiesQuery.all().map((e) => [e.id, e])),
      fortunes,
      edges: edgesQuery.all(),
      images,
      isFortune: (id) => fortunes.has(id),
    });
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
