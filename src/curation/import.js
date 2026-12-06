/**
 * Importing `curation/` into SQLite: the only place an edge or a figure
 * becomes confirmed or rejected, and the only writer of `entity.category`,
 * `fortune`, `fortune_estimate` and `source`; it also removes the images the
 * curation excludes. After an import the database says exactly what the
 * files say: a decision removed from `edges.json` or `figures.json` puts its
 * edge or figure back among the candidates, a fortune removed from
 * `fortunes.json` is no longer one.
 * Run by the crawl at the end of every pass, and by the review CLI.
 */

import { canonicalEnds } from "../shared/edge-kinds.js";
import { isQid, validateCuration } from "./files.js";

/** The fields of an `entities.json` entry that override an identity. */
const IDENTITY_FIELDS = ["kind", "label", "description", "inception"];

/**
 * An identity with what `curation/entities.json` says of it applied: the
 * crawl writes an entity through this, so a label corrected by hand is not
 * undone between the fetch and the import.
 *
 * @template {Record<string, unknown>} T
 * @param {T} identity
 * @param {Record<string, unknown> | undefined} override
 * @returns {T}
 */
export function withOverride(identity, override) {
  if (!override) return identity;
  const result = { ...identity };
  for (const field of IDENTITY_FIELDS) {
    if (Object.hasOwn(override, field)) result[field] = override[field];
  }
  return result;
}

/**
 * The `entities.json` entries keyed by reference.
 *
 * @param {import("./files.js").Curation} curation
 * @returns {Map<string, any>}
 */
export function overridesOf(curation) {
  return new Map(curation.entities.map((entry) => [entry.ref, entry]));
}

/**
 * The kinds of image `entities.json` excludes, keyed by reference.
 *
 * @param {import("./files.js").Curation} curation
 * @returns {Map<string, Set<string>>}
 */
export function excludedImagesOf(curation) {
  return new Map(
    curation.entities
      .filter((entry) => entry.exclude_images?.length > 0)
      .map((entry) => [entry.ref, new Set(entry.exclude_images)]),
  );
}

/**
 * @typedef {object} ImportCounts
 * @property {number} fortunes
 * @property {number} confirmed
 * @property {number} rejected
 * @property {number} estimates
 * @property {{ confirmed: number, rejected: number }} figures
 */

/**
 * Imports a curation in one transaction: on any error, nothing is written and
 * the error lists every problem found. An entity named by its QID must
 * already be in the database (the crawl fetches every QID the curation
 * names), unless `entities.json` gives its kind and label.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {import("./files.js").Curation} curation
 * @returns {ImportCounts}
 */
export function importCuration(db, curation) {
  const invalid = validateCuration(curation);
  if (invalid.length > 0) throw curationError(invalid);

  db.exec("BEGIN IMMEDIATE");
  try {
    const errors = [];
    writeEntities(db, curation.entities);
    removeExcludedImages(db, curation);
    const idOf = resolver(db, errors);
    db.exec("DELETE FROM source");
    const writeSources = sourceWriter(db);
    writeFortunes(db, curation, idOf, writeSources);
    const counts = writeEdges(db, curation.edges, idOf, writeSources);
    const figures = writeFigures(db, curation.figures, idOf, writeSources);
    if (errors.length > 0) throw curationError(errors);
    db.exec("COMMIT");
    return {
      fortunes: curation.fortunes.length,
      ...counts,
      estimates: curation.estimates.length,
      figures,
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/**
 * Writes `entities.json`: entities without a QID are created or updated by
 * slug, overrides land on entities by QID (created when the entry gives a
 * kind and a label). Categories are set from the file alone.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {any[]} entries
 */
function writeEntities(db, entries) {
  db.exec("UPDATE entity SET category = NULL");
  const findByQid = db.prepare("SELECT * FROM entity WHERE qid = ?");
  const findBySlug = db.prepare("SELECT * FROM entity WHERE slug = ?");
  const insert = db.prepare(
    `INSERT INTO entity (qid, slug, kind, label, description, inception, category)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const update = db.prepare(
    `UPDATE entity SET kind = ?, label = ?, description = ?, inception = ?, category = ?
     WHERE id = ?`,
  );
  for (const entry of entries) {
    const byQid = isQid(entry.ref);
    const row = byQid ? findByQid.get(entry.ref) : findBySlug.get(entry.ref);
    const category = entry.category ?? null;
    if (row) {
      const merged = withOverride(row, entry);
      update.run(
        merged.kind,
        merged.label,
        merged.description,
        merged.inception,
        category,
        row.id,
      );
    } else if (entry.kind != null && entry.label != null) {
      insert.run(
        byQid ? entry.ref : null,
        byQid ? null : entry.ref,
        entry.kind,
        entry.label,
        entry.description ?? null,
        entry.inception ?? null,
        category,
      );
    }
  }
}

/**
 * Deletes the image rows `entities.json` excludes, so an exclusion holds as
 * soon as it is imported; the crawl's images step then deletes their files
 * and never downloads them again. Removing an exclusion brings the image back
 * at the next crawl.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {import("./files.js").Curation} curation
 */
function removeExcludedImages(db, curation) {
  const remove = db.prepare(
    `DELETE FROM image WHERE kind = ? AND entity_id =
       (SELECT id FROM entity WHERE qid = ? OR slug = ?)`,
  );
  for (const [ref, kinds] of excludedImagesOf(curation)) {
    for (const kind of kinds) remove.run(kind, ref, ref);
  }
}

/**
 * A function from a reference to its entity id, recording an error for a
 * reference the database does not have.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {string[]} errors
 * @returns {(ref: string, at: string) => number | undefined}
 */
function resolver(db, errors) {
  const byQid = db.prepare("SELECT id FROM entity WHERE qid = ?");
  const bySlug = db.prepare("SELECT id FROM entity WHERE slug = ?");
  return (ref, at) => {
    const row = (isQid(ref) ? byQid : bySlug).get(ref);
    if (row) return Number(row.id);
    errors.push(
      isQid(ref)
        ? `${at}: ${ref} is not in the database: run the crawl, or give its kind and label in entities.json`
        : `${at}: ${ref} is not in entities.json`,
    );
    return undefined;
  };
}

/**
 * Writes the sources of one fact, in their order.
 *
 * @callback SourceWriter
 * @param {"edge_id" | "fortune_id" | "estimate_id" | "figure_id"} column The
 *   fact's table.
 * @param {number | bigint} id The fact's row.
 * @param {ReadonlyArray<import("../shared/sources.js").Source>} sources
 */

/**
 * @param {import("node:sqlite").DatabaseSync} db
 * @returns {SourceWriter}
 */
function sourceWriter(db) {
  const inserts = Object.fromEntries(
    ["edge_id", "fortune_id", "estimate_id", "figure_id"].map((column) => [
      column,
      db.prepare(
        `INSERT INTO source (${column}, position, url, title, published_on, checked_on, establishes)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ),
    ]),
  );
  return (column, id, sources) => {
    sources.forEach((source, index) => {
      inserts[column].run(
        id,
        index + 1,
        source.url,
        source.title ?? null,
        source.published_on ?? null,
        source.checked_on,
        JSON.stringify(source.establishes),
      );
    });
  };
}

/**
 * Replaces the fortunes and their estimates with the files'.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {import("./files.js").Curation} curation
 * @param {(ref: string, at: string) => number | undefined} idOf
 * @param {SourceWriter} writeSources
 */
function writeFortunes(db, curation, idOf, writeSources) {
  db.exec("DELETE FROM fortune_estimate; DELETE FROM fortune");
  const fortune = db.prepare(
    `INSERT INTO fortune (entity_id, label, is_foreign) VALUES (?, ?, ?)`,
  );
  curation.fortunes.forEach((entry, index) => {
    const id = idOf(entry.entity, `fortunes.json[${index}]`);
    if (id === undefined) return;
    fortune.run(id, entry.label, entry.foreign ? 1 : 0);
    writeSources("fortune_id", id, entry.sources);
  });
  const estimate = db.prepare(
    `INSERT INTO fortune_estimate
       (fortune_id, ranking, year, amount_eur, amount_usd, rank)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  curation.estimates.forEach((entry, index) => {
    const id = idOf(entry.fortune, `estimates.json[${index}]`);
    if (id === undefined) return;
    const row = estimate.run(
      id,
      entry.ranking,
      entry.year,
      entry.amount_eur ?? null,
      entry.amount_usd ?? null,
      entry.rank ?? null,
    );
    writeSources("estimate_id", row.lastInsertRowid, entry.sources);
  });
}

/**
 * Applies the edge decisions: every earlier decision is undone first (a
 * Wikidata edge back to candidate, an edge added by hand removed), then each
 * entry is laid on the edge it names, which is created when Wikidata never
 * suggested it. A field the entry leaves out keeps Wikidata's value.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {any[]} entries
 * @param {(ref: string, at: string) => number | undefined} idOf
 * @param {SourceWriter} writeSources
 * @returns {{ confirmed: number, rejected: number }}
 */
function writeEdges(db, entries, idOf, writeSources) {
  db.exec(`
    UPDATE edge SET status = 'candidate', controls = 0, price_amount = NULL,
      price_currency = NULL, checked_on = NULL
    WHERE origin = 'wikidata' AND status <> 'candidate';
    DELETE FROM edge WHERE origin = 'curation';
  `);
  const find = db.prepare(
    "SELECT * FROM edge WHERE from_id = ? AND to_id = ? AND kind = ?",
  );
  const insert = db.prepare(
    `INSERT INTO edge (from_id, to_id, kind, origin) VALUES (?, ?, ?, 'curation')`,
  );
  const update = db.prepare(
    `UPDATE edge SET status = ?, controls = ?, share_pct = ?, start_on = ?, end_on = ?,
       price_amount = ?, price_currency = ?, checked_on = ?
     WHERE id = ?`,
  );
  const counts = { confirmed: 0, rejected: 0 };
  entries.forEach((entry, index) => {
    const at = `edges.json[${index}]`;
    const from = idOf(entry.from, at);
    const to = idOf(entry.to, at);
    if (from === undefined || to === undefined) return;
    const ends = canonicalEnds(entry.kind, from, to);
    let row = find.get(...ends, entry.kind);
    if (!row) {
      insert.run(...ends, entry.kind);
      row = find.get(...ends, entry.kind);
    }
    const merged = { ...row, ...entry };
    update.run(
      entry.status,
      entry.controls ? 1 : 0,
      merged.share_pct ?? null,
      merged.start_on ?? null,
      merged.end_on ?? null,
      entry.price_amount ?? null,
      entry.price_currency ?? null,
      entry.checked_on ?? null,
      row.id,
    );
    if (entry.sources) writeSources("edge_id", row.id, entry.sources);
    counts[entry.status]++;
  });
  return counts;
}

/**
 * Applies the figure decisions as `writeEdges` does the edges': every
 * earlier decision undone first, then each entry laid on the figure it
 * names. A confirmation writes the amount and currency the curation read,
 * never Wikidata's, and creates the figure when Wikidata never proposed it;
 * a rejection of a figure the database does not have is kept in the file,
 * and holds once the crawl proposes it.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {any[]} entries
 * @param {(ref: string, at: string) => number | undefined} idOf
 * @param {SourceWriter} writeSources
 * @returns {{ confirmed: number, rejected: number }}
 */
function writeFigures(db, entries, idOf, writeSources) {
  db.exec(`
    UPDATE figure SET status = 'candidate', checked_on = NULL
    WHERE origin = 'wikidata' AND status <> 'candidate';
    DELETE FROM figure WHERE origin = 'curation';
  `);
  const find = db.prepare(
    "SELECT id FROM figure WHERE entity_id = ? AND measure = ? AND period = ?",
  );
  const insert = db.prepare(
    `INSERT INTO figure (entity_id, measure, period, amount, currency, status, origin)
     VALUES (?, ?, ?, ?, ?, 'confirmed', 'curation')`,
  );
  const confirm = db.prepare(
    `UPDATE figure SET status = 'confirmed', amount = ?, currency = ? WHERE id = ?`,
  );
  const reject = db.prepare(
    `UPDATE figure SET status = 'rejected', checked_on = ? WHERE id = ?`,
  );
  const counts = { confirmed: 0, rejected: 0 };
  entries.forEach((entry, index) => {
    const entity = idOf(entry.entity, `figures.json[${index}]`);
    if (entity === undefined) return;
    const key = [entity, entry.measure, entry.period];
    const row = find.get(...key);
    if (entry.status === "rejected") {
      if (row) reject.run(entry.checked_on, row.id);
      counts.rejected++;
      return;
    }
    const currency = entry.currency ?? null;
    let id = row?.id;
    if (id === undefined) {
      id = insert.run(...key, entry.amount, currency).lastInsertRowid;
    } else {
      confirm.run(entry.amount, currency, id);
    }
    writeSources("figure_id", id, entry.sources);
    counts.confirmed++;
  });
  return counts;
}

/**
 * @param {string[]} errors
 * @returns {Error}
 */
function curationError(errors) {
  return new Error(`curation/ cannot be imported:\n  ${errors.join("\n  ")}`);
}
