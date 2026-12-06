/**
 * One pass of the crawl, in four steps, each resumable from
 * `crawl_checkpoint` when a run is interrupted:
 *
 * 1. **discover**: from the fortunes of `curation/fortunes.json`, walk
 *    Wikidata breadth first, down what they own (`OWNS_DEPTH` levels) and to
 *    their relatives (`KIN_DEPTH`), writing each entity's identity;
 * 2. **edges**: read again the statements of every entity in the database and
 *    write the candidate edges whose two ends are both there, and the
 *    candidate figures (revenue, staff…) of each. A separate step because an
 *    edge can only be written once both its ends are known;
 * 3. **images**: read again every entity's logo (P154) and picture (P18),
 *    else the main image of its French Wikipedia article when it is on
 *    Commons, ask Commons for each file's licence and author, and download
 *    its thumbnail next to the database;
 * 4. **import** `curation/`, which confirms and rejects (no network).
 *
 * The crawl never changes a decided edge or figure: a rejected one stays
 * rejected, so it is never proposed again, and a confirmed one keeps what
 * the review set.
 */

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { canonicalEnds } from "../shared/edge-kinds.js";
import { IMAGE_KINDS } from "../shared/image-kinds.js";
import { edgeKey, isQid, validateCuration } from "../curation/files.js";
import {
  excludedImagesOf,
  importCuration,
  overridesOf,
  withOverride,
} from "../curation/import.js";
import {
  articleOf,
  edgesOf,
  figuresOf,
  identityOf,
  imagesOf,
} from "./claims.js";
import { FILES_PER_REQUEST } from "./commons.js";
import { ENTITIES_PER_REQUEST } from "./wikidata.js";
import { TITLES_PER_REQUEST } from "./wikipedia.js";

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
 * Where the walk starts: each fortune with a QID, each confirmed member of a
 * fortune, and each holding a confirmed `owns` leads to from those, with the
 * full depth; every other QID the curation names, with none, so its identity
 * is fetched and its edges found.
 *
 * A family's holdings are its members' on Wikidata, which has no statement
 * from a family to its members the walk could follow (and often no family
 * at all): a member confirmed by hand is where the family's walk starts.
 * Likewise an ownership Wikidata lacks (Bernard Arnault over Agache, the top
 * of LVMH) is walked from once confirmed by hand, even from a family slug.
 *
 * A confirmed holding starts the walk afresh, since what a person read and
 * confirmed is where the walk is sure to be: a group's titles several levels
 * below the fortune (Bolloré over Louis Hachette Group over Prisma Media)
 * are reached, while a guess from Wikidata is never followed further than
 * `OWNS_DEPTH`.
 *
 * @param {import("../curation/files.js").Curation} curation
 * @returns {Seed[]}
 */
export function seedsOf(curation) {
  const fortunes = new Set(curation.fortunes.map((f) => f.entity));
  const members = curation.edges
    .filter(
      (e) =>
        e.kind === "member_of" &&
        e.status === "confirmed" &&
        fortunes.has(e.to),
    )
    .map((e) => e.from);
  const owned = confirmedOwnership(curation);
  /** @type {Map<string, Seed>} */
  const depths = new Map();
  const queue = [...fortunes, ...members].map((ref) => ({
    qid: ref,
    owns: OWNS_DEPTH,
    kin: KIN_DEPTH,
  }));
  while (queue.length > 0) {
    const seed = queue.shift();
    if ((depths.get(seed.qid)?.owns ?? -1) >= seed.owns) continue;
    depths.set(seed.qid, seed);
    if (seed.owns === 0) continue;
    for (const to of owned.get(seed.qid) ?? []) {
      queue.push({ qid: to, owns: OWNS_DEPTH, kin: 0 });
    }
  }
  const seeds = new Map(
    [...depths.values()]
      .filter((seed) => isQid(seed.qid))
      .map((seed) => [seed.qid, seed]),
  );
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
 * The holdings each holder is confirmed to own in `curation/edges.json`, by
 * reference: the walk follows them as it follows Wikidata's.
 *
 * @param {import("../curation/files.js").Curation} curation
 * @returns {Map<string, string[]>}
 */
function confirmedOwnership(curation) {
  const owned = new Map();
  for (const edge of curation.edges) {
    if (edge.kind !== "owns" || edge.status !== "confirmed") continue;
    owned.set(edge.from, [...(owned.get(edge.from) ?? []), edge.to]);
  }
  return owned;
}

/**
 * @typedef {object} Sources What the crawl reads from the network.
 * @property {import("./wikidata.js").Wikidata} wikidata
 * @property {import("./commons.js").Commons} commons
 * @property {import("./wikipedia.js").Wikipedia} wikipedia
 */

/**
 * @typedef {object} CrawlOptions
 * @property {(line: string) => void} [log]
 * @property {() => string} [now] The time, ISO 8601.
 */

/** The steps of a pass that read the network, in order. */
const STEPS = ["discover", "edges", "images"];

/**
 * Runs a whole pass: discover, edges, images, import. The curation is checked
 * before the first request, so a typo in it costs no network time.
 *
 * A pass resumes at the last step with a cursor: a finished step hands over
 * to the next by giving it its starting cursor, so a run stopped at edges or
 * images never walks Wikidata again from the fortunes.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {Sources} sources
 * @param {import("../curation/files.js").Curation} curation
 * @param {CrawlOptions & { imagesDir: string }} options `imagesDir`: where
 *   thumbnails are stored, next to the database.
 * @returns {Promise<import("../curation/import.js").ImportCounts>}
 */
export async function runCrawl(db, sources, curation, options) {
  const errors = validateCuration(curation);
  if (errors.length > 0) {
    throw new Error(`curation/ is invalid:\n  ${errors.join("\n  ")}`);
  }
  const { now = () => new Date().toISOString() } = options;
  const run = {
    discover: () => discover(db, sources.wikidata, curation, options),
    edges: () => collectEdges(db, sources.wikidata, options),
    images: () => collectImages(db, sources, curation, options),
  };
  const at = STEPS.findLastIndex((step) => readCheckpoint(db, step) != null);
  for (let i = Math.max(at, 0); i < STEPS.length; i++) {
    await run[STEPS[i]]();
    if (i + 1 < STEPS.length) writeCheckpoint(db, STEPS[i + 1], 0, now());
  }
  return importCuration(db, curation);
}

/**
 * The discover step. Its checkpoint holds the queue and what was seen, so an
 * interrupted walk resumes where it stopped; a finished one clears it, and
 * the next pass walks again from the fortunes, refreshing every identity.
 *
 * An entity is walked from with the largest depth it was reached with: one
 * met first as a relative and later as a holding is walked again. The walk
 * down ownership follows Wikidata and the ownerships confirmed by hand (each
 * walked from with the full depth again, as in `seedsOf`), and
 * never an ownership `curation/edges.json` rejects: rejecting the edge to an
 * out-of-scope subsidiary prunes everything it holds.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {import("./wikidata.js").Wikidata} wikidata
 * @param {import("../curation/files.js").Curation} curation
 * @param {CrawlOptions} [options]
 */
export async function discover(db, wikidata, curation, options = {}) {
  const { log = () => {}, now = () => new Date().toISOString() } = options;
  const overrides = overridesOf(curation);
  const owned = confirmedOwnership(curation);
  const rejected = new Set(
    curation.edges.filter((e) => e.status === "rejected").map(edgeKey),
  );
  const walks = (from, to) =>
    !rejected.has(edgeKey({ from, to, kind: "owns" }));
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
          if (
            seed.owns > 0 &&
            edge.from === entity.id &&
            !edge.end_on &&
            walks(edge.from, other)
          ) {
            next.push({ qid: other, owns: seed.owns - 1, kin: 0 });
          }
        } else if (seed.kin > 0) {
          next.push({ qid: other, owns: 0, kin: seed.kin - 1 });
        }
      }
      if (seed.owns === 0) continue;
      for (const to of owned.get(seed.qid) ?? []) {
        if (isQid(to)) next.push({ qid: to, owns: OWNS_DEPTH, kin: 0 });
      }
    }
    const owners = batch.filter((seed) => seed.owns > 0);
    const budget = new Map(owners.map((seed) => [seed.qid, seed.owns]));
    for (const { item, owner } of await wikidata.ownedBy(
      owners.map((seed) => seed.qid),
    )) {
      if (walks(owner, item)) {
        next.push({ qid: item, owns: budget.get(owner) - 1, kin: 0 });
      }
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
 * again and turned into candidate edges and figures. Its checkpoint is the
 * last entity done.
 *
 * A new edge is a candidate. A candidate seen again takes Wikidata's current
 * share and dates; a decided edge (confirmed, rejected, or added by hand) is
 * left as it is.
 *
 * A figure is proposed for the latest period of each measure only
 * (`figuresOf`): a candidate of an older period, from Wikidata, is deleted
 * when a later one comes, while a decided figure stays as it is.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {import("./wikidata.js").Wikidata} wikidata
 * @param {CrawlOptions} [options]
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
  const upsertFigure = db.prepare(
    `INSERT INTO figure (entity_id, measure, period, amount, currency, origin,
                         wikidata_statement, reference_url)
     VALUES (:entity_id, :measure, :period, :amount, :currency, 'wikidata',
             :statement, :reference_url)
     ON CONFLICT (entity_id, measure, period) DO UPDATE SET amount = excluded.amount,
       currency = excluded.currency, wikidata_statement = excluded.wikidata_statement,
       reference_url = excluded.reference_url
     WHERE figure.status = 'candidate' AND figure.origin = 'wikidata'`,
  );
  // The candidates from Wikidata the latest periods no longer include.
  const dropStale = db.prepare(
    `DELETE FROM figure WHERE entity_id = ? AND status = 'candidate'
       AND origin = 'wikidata'
       AND measure || ' ' || period NOT IN (SELECT value FROM json_each(?))`,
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
        const figures = figuresOf(entity);
        for (const figure of figures) {
          upsertFigure.run({ entity_id: row.id, ...figure });
        }
        dropStale.run(
          row.id,
          JSON.stringify(figures.map((f) => `${f.measure} ${f.period}`)),
        );
      }
      after = Number(rows.at(-1).id);
      writeCheckpoint(db, "edges", after, now());
    });
    log(`edges: up to entity ${after}, ${written} statements read`);
  }
  writeCheckpoint(db, "edges", null, now());
}

/** The extensions a thumbnail may have, and the one it is stored with. */
const THUMB_EXTENSIONS = {
  ".png": ".png",
  ".jpg": ".jpg",
  ".jpeg": ".jpg",
  ".gif": ".gif",
  ".webp": ".webp",
};

/**
 * The names the images step gives the files it stores (with `.part` while one
 * is being written): only these are ever deleted from the folder.
 */
const IMAGE_FILE = /^Q\d+-[a-z]+-[0-9a-f]{12}\.(png|jpg|gif|webp)(\.part)?$/;

/**
 * The images step: every entity with a QID, in id order, its logo (P154) and
 * picture (P18) read again, their licence and author asked of Commons, and
 * their thumbnails downloaded into `imagesDir`. Its checkpoint is the last
 * entity done.
 *
 * An entity Wikidata gives neither a logo nor a picture falls back on the
 * main image of its French Wikipedia article (the `article` kind), when the
 * article has one that is free and on Commons: the licence is then known
 * like any other's. One Wikidata gives an image of, even an excluded one,
 * never does, so an exclusion is not undone by the same file coming back
 * by the article.
 *
 * A thumbnail is downloaded again only when the Commons file or its upload
 * changed (the stored name carries a hash of both) or the file is missing;
 * the licence and author are refreshed on every pass. An image Wikidata no
 * longer gives, Commons no longer has, or `curation/entities.json` excludes
 * loses its row; one whose download fails keeps the row it had. A finished
 * step deletes the files no row names any more.
 *
 * An image is stored even without a licence, so the step knows it has it;
 * it is never served (`isServableImage`).
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {Sources} sources
 * @param {import("../curation/files.js").Curation} curation
 * @param {CrawlOptions & { imagesDir: string }} options
 */
export async function collectImages(
  db,
  { wikidata, commons, wikipedia },
  curation,
  options,
) {
  const {
    imagesDir,
    log = () => {},
    now = () => new Date().toISOString(),
  } = options;
  await mkdir(imagesDir, { recursive: true });
  const excluded = excludedImagesOf(curation);
  let after = readCheckpoint(db, "images") ?? 0;
  const page = db.prepare(
    `SELECT id, qid FROM entity WHERE qid IS NOT NULL AND id > ? ORDER BY id LIMIT ${ENTITIES_PER_REQUEST}`,
  );
  const stored = db.prepare(
    "SELECT file FROM image WHERE entity_id = ? AND kind = ?",
  );
  const remove = db.prepare(
    "DELETE FROM image WHERE entity_id = ? AND kind = ?",
  );
  const upsert = db.prepare(
    `INSERT INTO image (entity_id, kind, file, commons_url, license, author, retrieved_on)
     VALUES (:entity_id, :kind, :file, :commons_url, :license, :author, :retrieved_on)
     ON CONFLICT (entity_id, kind) DO UPDATE SET file = excluded.file,
       commons_url = excluded.commons_url, license = excluded.license,
       author = excluded.author, retrieved_on = excluded.retrieved_on`,
  );

  let downloaded = 0;
  for (;;) {
    const rows = page.all(after);
    if (rows.length === 0) break;
    const entities = await wikidata.entities(rows.map((row) => row.qid));
    const wanted = [];
    /**
     * The claims of the entities falling back on their article, by title.
     *
     * @type {Map<string, import("./claims.js").ImageClaim[][]>}
     */
    const fallbacks = new Map();
    for (const row of rows) {
      const entity = entities.get(row.qid);
      if (!entity) continue;
      const found = imagesOf(entity);
      const claims = found.filter(
        ({ kind }) => !excluded.get(row.qid)?.has(kind),
      );
      const article = articleOf(entity);
      if (
        found.length === 0 &&
        article &&
        !excluded.get(row.qid)?.has("article")
      ) {
        fallbacks.set(article, [...(fallbacks.get(article) ?? []), claims]);
      }
      wanted.push({ row, claims });
    }
    for (const [title, file] of await articleImages(wikipedia, [
      ...fallbacks.keys(),
    ])) {
      for (const claims of fallbacks.get(title)) {
        claims.push({ kind: "article", file });
      }
    }
    const infos = await imageInfos(
      commons,
      wanted.flatMap(({ claims }) => claims.map((claim) => claim.file)),
    );
    const day = now().slice(0, 10);

    const writes = [];
    const kept = new Set();
    for (const { row, claims } of wanted) {
      for (const { kind, file } of claims) {
        const info = infos.get(file);
        const name = info && thumbName(row.qid, kind, info);
        if (!name) continue;
        const target = path.join(imagesDir, name);
        if (stored.get(row.id, kind)?.file !== name || !existsSync(target)) {
          try {
            const bytes = await commons.thumbnail(info.thumb_url);
            await writeAtomically(target, bytes);
            downloaded++;
          } catch (error) {
            log(
              `images: ${row.qid} ${kind} (${file}) skipped: ${error.message}`,
            );
            kept.add(`${row.id} ${kind}`);
            continue;
          }
        }
        writes.push({
          entity_id: row.id,
          kind,
          file: name,
          commons_url: info.commons_url,
          license: info.license,
          author: info.author,
          retrieved_on: day,
        });
      }
    }

    transaction(db, () => {
      for (const { row } of wanted) {
        for (const kind of Object.keys(IMAGE_KINDS)) {
          if (!kept.has(`${row.id} ${kind}`)) remove.run(row.id, kind);
        }
      }
      for (const image of writes) upsert.run(image);
      after = Number(rows.at(-1).id);
      writeCheckpoint(db, "images", after, now());
    });
    log(`images: up to entity ${after}, ${downloaded} downloaded`);
  }
  writeCheckpoint(db, "images", null, now());
  await sweepImages(db, imagesDir);
}

/**
 * The main image of each article, asked in as few requests as the French
 * Wikipedia allows.
 *
 * @param {import("./wikipedia.js").Wikipedia} wikipedia
 * @param {string[]} titles
 * @returns {Promise<Map<string, string>>}
 */
async function articleImages(wikipedia, titles) {
  const images = new Map();
  for (let i = 0; i < titles.length; i += TITLES_PER_REQUEST) {
    const chunk = titles.slice(i, i + TITLES_PER_REQUEST);
    for (const [title, file] of await wikipedia.pageImages(chunk)) {
      images.set(title, file);
    }
  }
  return images;
}

/**
 * What Commons says of each file, asked in as few requests as it allows.
 *
 * @param {import("./commons.js").Commons} commons
 * @param {string[]} files
 * @returns {Promise<Map<string, import("./commons.js").ImageInfo>>}
 */
async function imageInfos(commons, files) {
  const unique = [...new Set(files)];
  const infos = new Map();
  for (let i = 0; i < unique.length; i += FILES_PER_REQUEST) {
    const chunk = unique.slice(i, i + FILES_PER_REQUEST);
    for (const [file, info] of await commons.imageInfo(chunk)) {
      infos.set(file, info);
    }
  }
  return infos;
}

/**
 * The name a thumbnail is stored under: the entity, the kind, and a hash of
 * the thumbnail's URL and upload time, so a new upload gets a new name and a
 * browser's cached copy is never stale. Null for a type the server does not
 * serve.
 *
 * @param {string} qid
 * @param {string} kind
 * @param {import("./commons.js").ImageInfo} info
 * @returns {string | null}
 */
export function thumbName(qid, kind, info) {
  const { pathname } = new URL(info.thumb_url);
  const extension = THUMB_EXTENSIONS[path.extname(pathname).toLowerCase()];
  if (!extension) return null;
  const hash = createHash("sha1")
    .update(`${info.thumb_url} ${info.uploaded_at ?? ""}`)
    .digest("hex")
    .slice(0, 12);
  return `${qid}-${kind}-${hash}${extension}`;
}

/**
 * Writes a file whole or not at all: an interrupted download never leaves a
 * truncated image under its final name.
 *
 * @param {string} file
 * @param {Uint8Array} bytes
 */
async function writeAtomically(file, bytes) {
  await writeFile(`${file}.part`, bytes);
  await rename(`${file}.part`, file);
}

/**
 * Deletes the stored thumbnails no `image` row names: replaced by a new
 * upload, gone from Wikidata, or excluded by the curation. Only files named
 * as the images step names them are touched.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {string} imagesDir
 */
async function sweepImages(db, imagesDir) {
  const named = new Set(
    db
      .prepare("SELECT file FROM image")
      .all()
      .map((row) => row.file),
  );
  for (const file of await readdir(imagesDir)) {
    if (IMAGE_FILE.test(file) && !named.has(file)) {
      await rm(path.join(imagesDir, file), { force: true });
    }
  }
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
