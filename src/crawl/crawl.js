/**
 * One pass of the crawl, in three steps, each resumable from
 * `crawl_checkpoint` when a run is interrupted:
 *
 * 1. **discover**: from the fortunes of `curation/fortunes.json`, walk
 *    Wikidata breadth first, down what they own (`OWNS_DEPTH` levels) and to
 *    their relatives (`KIN_DEPTH`), writing each entity's identity;
 * 2. **edges**: read again the statements of every entity in the database and
 *    write the candidate edges whose two ends are both there. A separate step
 *    because an edge can only be written once both its ends are known;
 * 3. **import** `curation/`, which confirms and rejects (no network).
 *
 * The crawl never changes a decided edge: a rejected edge stays rejected, so
 * it is never proposed again, and a confirmed one keeps what the review set.
 */

import { canonicalEnds } from "../shared/edge-kinds.js";
import { isQid, validateCuration } from "../curation/files.js";
import {
  importCuration,
  overridesOf,
  withOverride,
} from "../curation/import.js";
import { edgesOf, identityOf } from "./claims.js";
import { ENTITIES_PER_REQUEST } from "./wikidata.js";

/** Levels of ownership walked down from a fortune. */
export const OWNS_DEPTH = 3;

/** Steps of kinship walked from a fortune. */
export const KIN_DEPTH = 1;

/**
 * @typedef {object} Seed Where the walk starts, and how far it may go from
 *   there.
 * @property {string} qid
 * @property {number} owns Levels of ownership left to walk down.
 * @property {number} kin Steps of kinship left to walk.
 */

/**
 * Where the walk starts: each fortune with a QID, with the full depth; every
 * other QID the curation names, with none, so its identity is fetched and
 * its edges found.
 *
 * @param {import("../curation/files.js").Curation} curation
 * @returns {Seed[]}
 */
export function seedsOf(curation) {
  const seeds = new Map();
  for (const { entity } of curation.fortunes) {
    if (isQid(entity)) {
      seeds.set(entity, { qid: entity, owns: OWNS_DEPTH, kin: KIN_DEPTH });
    }
  }
  const named = [
    ...curation.entities.map((e) => e.ref),
    ...curation.edges.flatMap((e) => [e.from, e.to]),
  ];
  for (const ref of named) {
    if (isQid(ref) && !seeds.has(ref)) {
      seeds.set(ref, { qid: ref, owns: 0, kin: 0 });
    }
  }
  return [...seeds.values()];
}

/**
 * Runs a whole pass: discover, edges, import. The curation is checked before
 * the first request, so a typo in it costs no network time.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {import("./wikidata.js").Wikidata} wikidata
 * @param {import("../curation/files.js").Curation} curation
 * @param {{ log?: (line: string) => void, now?: () => string }} [options]
 * @returns {Promise<import("../curation/import.js").ImportCounts>}
 */
export async function runCrawl(db, wikidata, curation, options = {}) {
  const errors = validateCuration(curation);
  if (errors.length > 0) {
    throw new Error(`curation/ is invalid:\n  ${errors.join("\n  ")}`);
  }
  await discover(db, wikidata, curation, options);
  await collectEdges(db, wikidata, options);
  return importCuration(db, curation);
}

/**
 * The discover step. Its checkpoint holds the queue and what was seen, so an
 * interrupted walk resumes where it stopped; a finished one clears it, and
 * the next pass walks again from the fortunes, refreshing every identity.
 *
 * An entity is walked from with the largest depth it was reached with: one
 * met first as a relative and later as a holding is walked again.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {import("./wikidata.js").Wikidata} wikidata
 * @param {import("../curation/files.js").Curation} curation
 * @param {{ log?: (line: string) => void, now?: () => string }} [options]
 */
export async function discover(db, wikidata, curation, options = {}) {
  const { log = () => {}, now = () => new Date().toISOString() } = options;
  const overrides = overridesOf(curation);
  /** @type {{ queue: Seed[], seen: Record<string, [number, number]> }} */
  const state = readCheckpoint(db, "discover") ?? { queue: [], seen: {} };
  if (state.queue.length === 0) {
    for (const seed of seedsOf(curation)) enqueue(state, seed);
  } else {
    log(`discover: resuming, ${state.queue.length} entities queued`);
  }
  const upsert = db.prepare(
    `INSERT INTO entity (qid, kind, label, description, inception)
     VALUES (:qid, :kind, :label, :description, :inception)
     ON CONFLICT (qid) DO UPDATE SET kind = excluded.kind, label = excluded.label,
       description = excluded.description, inception = excluded.inception`,
  );

  let done = 0;
  while (state.queue.length > 0) {
    const batch = state.queue.slice(0, ENTITIES_PER_REQUEST);
    const entities = await wikidata.entities(batch.map((seed) => seed.qid));
    const next = [];
    for (const seed of batch) {
      const entity = entities.get(seed.qid);
      if (!entity) continue;
      for (const edge of edgesOf(entity)) {
        const other = edge.from === entity.id ? edge.to : edge.from;
        if (edge.kind === "owns") {
          // Down only: an owner of a holding is out of scope.
          if (seed.owns > 0 && edge.from === entity.id && !edge.end_on) {
            next.push({ qid: other, owns: seed.owns - 1, kin: 0 });
          }
        } else if (seed.kin > 0) {
          next.push({ qid: other, owns: 0, kin: seed.kin - 1 });
        }
      }
    }
    const owners = batch.filter((seed) => seed.owns > 0);
    const budget = new Map(owners.map((seed) => [seed.qid, seed.owns]));
    for (const { item, owner } of await wikidata.ownedBy(
      owners.map((seed) => seed.qid),
    )) {
      next.push({ qid: item, owns: budget.get(owner) - 1, kin: 0 });
    }

    transaction(db, () => {
      for (const seed of batch) {
        const entity = entities.get(seed.qid);
        if (!entity) continue;
        const identity = identityOf(entity);
        upsert.run(withOverride(identity, overrides.get(identity.qid)));
      }
      state.queue.splice(0, batch.length);
      for (const seed of next) enqueue(state, seed);
      writeCheckpoint(db, "discover", state.queue.length ? state : null, now());
    });
    done += batch.length;
    log(`discover: ${done} fetched, ${state.queue.length} queued`);
  }
}

/**
 * Queues a seed unless it was already reached with at least its depths.
 *
 * @param {{ queue: Seed[], seen: Record<string, [number, number]> }} state
 * @param {Seed} seed
 */
function enqueue(state, seed) {
  const [owns, kin] = state.seen[seed.qid] ?? [-1, -1];
  if (seed.owns <= owns && seed.kin <= kin) return;
  const best = {
    ...seed,
    owns: Math.max(owns, seed.owns),
    kin: Math.max(kin, seed.kin),
  };
  state.seen[seed.qid] = [best.owns, best.kin];
  state.queue.push(best);
}

/**
 * The edges step: every entity with a QID, in id order, its statements read
 * again and turned into candidate edges. Its checkpoint is the last entity
 * done.
 *
 * A new edge is a candidate. A candidate seen again takes Wikidata's current
 * share and dates; a decided edge (confirmed, rejected, or added by hand) is
 * left as it is.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {import("./wikidata.js").Wikidata} wikidata
 * @param {{ log?: (line: string) => void, now?: () => string }} [options]
 */
export async function collectEdges(db, wikidata, options = {}) {
  const { log = () => {}, now = () => new Date().toISOString() } = options;
  let after = readCheckpoint(db, "edges") ?? 0;
  const page = db.prepare(
    `SELECT id, qid FROM entity WHERE qid IS NOT NULL AND id > ? ORDER BY id LIMIT ${ENTITIES_PER_REQUEST}`,
  );
  const idOf = db.prepare("SELECT id FROM entity WHERE qid = ?");
  const upsert = db.prepare(
    `INSERT INTO edge (from_id, to_id, kind, share_pct, start_on, end_on, origin, wikidata_statement)
     VALUES (?, ?, ?, ?, ?, ?, 'wikidata', ?)
     ON CONFLICT (from_id, to_id, kind) DO UPDATE SET share_pct = excluded.share_pct,
       start_on = excluded.start_on, end_on = excluded.end_on,
       wikidata_statement = excluded.wikidata_statement
     WHERE edge.status = 'candidate' AND edge.origin = 'wikidata'`,
  );

  let written = 0;
  for (;;) {
    const rows = page.all(after);
    if (rows.length === 0) break;
    const entities = await wikidata.entities(rows.map((row) => row.qid));
    transaction(db, () => {
      for (const row of rows) {
        const entity = entities.get(row.qid);
        if (!entity) continue;
        for (const edge of edgesOf(entity)) {
          // The entity's own row, even when Wikidata redirected its QID.
          const from =
            edge.from === entity.id ? row.id : idOf.get(edge.from)?.id;
          const to = edge.to === entity.id ? row.id : idOf.get(edge.to)?.id;
          if (from == null || to == null || from === to) continue;
          const [a, b] = canonicalEnds(edge.kind, Number(from), Number(to));
          upsert.run(
            a,
            b,
            edge.kind,
            edge.share_pct,
            edge.start_on,
            edge.end_on,
            edge.statement,
          );
          written++;
        }
      }
      after = Number(rows.at(-1).id);
      writeCheckpoint(db, "edges", after, now());
    });
    log(`edges: up to entity ${after}, ${written} statements read`);
  }
  writeCheckpoint(db, "edges", null, now());
}

/**
 * The cursor a step left, or null when the step has none (never run, or
 * finished).
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {string} step
 * @returns {any}
 */
function readCheckpoint(db, step) {
  const row = db
    .prepare("SELECT cursor FROM crawl_checkpoint WHERE step = ?")
    .get(step);
  return row?.cursor == null ? null : JSON.parse(row.cursor);
}

/**
 * Records where a step stands; a null cursor marks it finished, so the next
 * pass starts it over.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {string} step
 * @param {any} cursor
 * @param {string} at
 */
function writeCheckpoint(db, step, cursor, at) {
  db.prepare(
    `INSERT INTO crawl_checkpoint (step, cursor, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (step) DO UPDATE SET cursor = excluded.cursor, updated_at = excluded.updated_at`,
  ).run(step, cursor == null ? null : JSON.stringify(cursor), at);
}

/**
 * Runs a function in one transaction.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {() => void} work
 */
function transaction(db, work) {
  db.exec("BEGIN IMMEDIATE");
  try {
    work();
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
