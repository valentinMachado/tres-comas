/**
 * The candidate edges and figures the crawl proposed and nobody has decided
 * yet: what the interactive review asks about one at a time, and what
 * `--json` hands to the `populate` skill in one go
 * (`.claude/skills/populate/SKILL.md`). Each carries what Wikidata says of
 * it and the fortunes it leads up to, so a review can take one fortune at a
 * time.
 */

import { IGNORED_KINDS } from "../crawl/claims.js";
import { EDGE_KINDS } from "../shared/edge-kinds.js";
import { frenchDate, frenchFigure } from "../shared/format.js";
import { MEASURES } from "../shared/measures.js";
import { fortunesOf } from "../shared/ownership.js";
import { edgeKey, figureKey } from "./files.js";

/**
 * The category the review suggests for an entity of a kind, accepted with
 * Enter; a kind missing here suggests none.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const CATEGORY_BY_KIND = Object.freeze({
  media: "media",
  club: "sport",
  estate: "wine",
  foundation: "art",
  collection: "art",
  artwork: "art",
  property: "prestige",
  vessel: "prestige",
  person: "family",
});

/**
 * One end of a candidate, as the database knows it.
 *
 * @typedef {object} CandidateEnd
 * @property {string} label
 * @property {string} kind
 * @property {string | null} description
 * @property {string | null} category The category decided, if any.
 */

/**
 * @typedef {object} Candidate
 * @property {string} from The holder's reference.
 * @property {string} to
 * @property {string} kind
 * @property {{ from: CandidateEnd, to: CandidateEnd }} ends
 * @property {number | null} share_pct Wikidata's share.
 * @property {string | null} start_on Wikidata's dates.
 * @property {string | null} end_on
 * @property {string | null} statement The Wikidata statement it comes from.
 * @property {string[]} fortunes The references of the fortunes it leads up
 *   to, by the linked walk over every edge not rejected.
 */

/**
 * The candidates not yet decided in `curation/edges.json`, ownership first,
 * then by the holder's name; with `fortune`, only those leading up to it. An
 * edge with an end of a kind in `IGNORED_KINDS` is never one.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {import("./files.js").Curation} curation
 * @param {{ fortune?: string | null }} [options]
 * @returns {Candidate[]}
 * @throws {Error} When `fortune` names no fortune of the database.
 */
export function listCandidates(db, curation, { fortune = null } = {}) {
  checkFortune(fortuneRefs(db), fortune);
  const decided = new Set(curation.edges.map(edgeKey));
  const leadsTo = walker(db);
  return db
    .prepare(
      `SELECT coalesce(f.qid, f.slug) AS "from", coalesce(t.qid, t.slug) AS "to",
         e.kind, e.from_id, e.to_id,
         f.label AS fromLabel, f.kind AS fromKind, f.description AS fromDescription,
         f.category AS fromCategory,
         t.label AS toLabel, t.kind AS toKind, t.description AS toDescription,
         t.category AS toCategory,
         e.share_pct, e.start_on, e.end_on, e.wikidata_statement AS statement
       FROM edge e JOIN entity f ON f.id = e.from_id JOIN entity t ON t.id = e.to_id
       WHERE e.status = 'candidate'
         AND f.kind NOT IN (SELECT value FROM json_each(:ignored))
         AND t.kind NOT IN (SELECT value FROM json_each(:ignored))
       ORDER BY e.kind <> 'owns', f.label, t.label, e.kind`,
    )
    .all({ ignored: JSON.stringify(IGNORED_KINDS) })
    .filter((row) => !decided.has(edgeKey(row)))
    .map((row) => ({
      from: row.from,
      to: row.to,
      kind: row.kind,
      ends: {
        from: end(row, "from"),
        to: end(row, "to"),
      },
      share_pct: row.share_pct,
      start_on: row.start_on,
      end_on: row.end_on,
      statement: row.statement,
      fortunes: [...new Set([...leadsTo(row.from_id), ...leadsTo(row.to_id)])],
    }))
    .filter(
      (candidate) => fortune === null || candidate.fortunes.includes(fortune),
    );
}

/**
 * @typedef {object} FigureCandidate
 * @property {string} entity Its entity's reference.
 * @property {CandidateEnd} about Its entity, as the database knows it.
 * @property {string} measure A code of `MEASURES`.
 * @property {string} period
 * @property {number} amount Wikidata's amount.
 * @property {string | null} currency
 * @property {string | null} statement The Wikidata statement it comes from.
 * @property {string | null} reference_url The page Wikidata cites for it.
 * @property {string[]} fortunes The references of the fortunes its entity
 *   leads up to, as for an edge.
 */

/**
 * The candidate figures not yet decided in `curation/figures.json`, by the
 * entity's name, then in the order of `MEASURES`; with `fortune`, only
 * those whose entity leads up to it. An entity of a kind in `IGNORED_KINDS`
 * has none.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {import("./files.js").Curation} curation
 * @param {{ fortune?: string | null }} [options]
 * @returns {FigureCandidate[]}
 * @throws {Error} When `fortune` names no fortune of the database.
 */
export function listFigureCandidates(db, curation, { fortune = null } = {}) {
  checkFortune(fortuneRefs(db), fortune);
  const decided = new Set(curation.figures.map(figureKey));
  const leadsTo = walker(db);
  const order = Object.keys(MEASURES);
  return db
    .prepare(
      `SELECT coalesce(e.qid, e.slug) AS entity, e.id AS entity_id, e.label,
         e.kind, e.description, e.category, f.measure, f.period, f.amount,
         f.currency, f.wikidata_statement AS statement, f.reference_url
       FROM figure f JOIN entity e ON e.id = f.entity_id
       WHERE f.status = 'candidate'
         AND e.kind NOT IN (SELECT value FROM json_each(:ignored))`,
    )
    .all({ ignored: JSON.stringify(IGNORED_KINDS) })
    .filter((row) => !decided.has(figureKey(row)))
    .toSorted(
      (a, b) =>
        a.label.localeCompare(b.label) ||
        Number(a.entity_id) - Number(b.entity_id) ||
        order.indexOf(a.measure) - order.indexOf(b.measure),
    )
    .map((row) => ({
      entity: row.entity,
      about: {
        label: row.label,
        kind: row.kind,
        description: row.description,
        category: row.category,
      },
      measure: row.measure,
      period: row.period,
      amount: row.amount,
      currency: row.currency,
      statement: row.statement,
      reference_url: row.reference_url,
      fortunes: leadsTo(row.entity_id),
    }))
    .filter(
      (candidate) => fortune === null || candidate.fortunes.includes(fortune),
    );
}

/**
 * A figure in words, as the review shows it: « Le Journal — Chiffre
 * d'affaires (2024) : 310 M€ ».
 *
 * @param {{ about: { label: string }, measure: string, period: string,
 *   amount: number, currency: string | null }} candidate
 * @returns {string}
 */
export function figureSays(candidate) {
  return `${candidate.about.label} — ${MEASURES[candidate.measure].label} (${frenchDate(candidate.period)}) : ${frenchFigure(candidate)}`;
}

/**
 * The non-interactive review: the candidates, edges and figures, as the
 * `populate` skill reads them, each with the decision it awaits, and every
 * fortune with how many of each lead up to it, so a batch can be chosen. Its shape is
 * documented in `curation/README.md`.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {import("./files.js").Curation} curation
 * @param {{ fortune?: string | null }} [options]
 */
export function candidatesReport(db, curation, { fortune = null } = {}) {
  const refs = fortuneRefs(db);
  checkFortune(refs, fortune);
  const all = listCandidates(db, curation);
  const allFigures = listFigureCandidates(db, curation);
  const counts = { edges: new Map(), figures: new Map() };
  let unattached = 0;
  for (const candidate of all) {
    if (candidate.fortunes.length === 0) unattached++;
  }
  for (const [name, list] of /** @type {const} */ ([
    ["edges", all],
    ["figures", allFigures],
  ])) {
    for (const candidate of list) {
      for (const ref of candidate.fortunes) {
        counts[name].set(ref, (counts[name].get(ref) ?? 0) + 1);
      }
    }
  }
  const fortunes = [...refs].map(([ref, label]) => ({
    ref,
    label,
    candidates: counts.edges.get(ref) ?? 0,
    figures: counts.figures.get(ref) ?? 0,
  }));
  const keep = (candidate) =>
    fortune === null || candidate.fortunes.includes(fortune);
  return {
    fortune,
    fortunes,
    unattached,
    candidates: all.filter(keep).map((candidate) => ({
      from: candidate.from,
      to: candidate.to,
      kind: candidate.kind,
      says: `${candidate.ends.from.label} — ${EDGE_KINDS[candidate.kind].label} → ${candidate.ends.to.label}`,
      ends: candidate.ends,
      wikidata: {
        share_pct: candidate.share_pct,
        start_on: candidate.start_on,
        end_on: candidate.end_on,
        url: wikidataUrl(candidate.statement),
      },
      suggested_category:
        candidate.kind === "owns" && candidate.ends.to.category === null
          ? (CATEGORY_BY_KIND[candidate.ends.to.kind] ?? null)
          : null,
      fortunes: candidate.fortunes,
    })),
    figures: allFigures.filter(keep).map((candidate) => ({
      entity: candidate.entity,
      measure: candidate.measure,
      period: candidate.period,
      says: figureSays(candidate),
      about: candidate.about,
      wikidata: {
        amount: candidate.amount,
        currency: candidate.currency,
        url: wikidataUrl(candidate.statement),
        reference_url: candidate.reference_url,
      },
      fortunes: candidate.fortunes,
    })),
  };
}

/**
 * The page of the Wikidata item a statement belongs to, or null for an edge
 * with no statement.
 *
 * @param {string | null} statement
 * @returns {string | null}
 */
export function wikidataUrl(statement) {
  if (!statement) return null;
  return `https://www.wikidata.org/wiki/${statement.split("$")[0]}`;
}

/**
 * The fortunes of the database, reference to label, in the label's order.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @returns {Map<string, string>}
 */
function fortuneRefs(db) {
  const rows = db
    .prepare(
      `SELECT coalesce(e.qid, e.slug) AS ref, f.label
       FROM fortune f JOIN entity e ON e.id = f.entity_id ORDER BY f.label`,
    )
    .all();
  return new Map(rows.map((row) => [row.ref, row.label]));
}

/**
 * @param {Map<string, string>} fortunes
 * @param {string | null} fortune
 * @throws {Error} When `fortune` names no fortune of the database.
 */
function checkFortune(fortunes, fortune) {
  if (fortune !== null && !fortunes.has(fortune)) {
    throw new Error(`${fortune} is not a fortune of the database`);
  }
}

/**
 * The references of the fortunes an entity leads up to, itself included when
 * it is one: the linked walk over the edges not rejected, candidates
 * included, since a candidate is what links a new possession to its fortune.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @returns {(id: number) => string[]}
 */
function walker(db) {
  const rows = db
    .prepare(
      `SELECT e.id, coalesce(e.qid, e.slug) AS ref FROM entity e
       JOIN fortune f ON f.entity_id = e.id`,
    )
    .all();
  const refOf = new Map(rows.map((row) => [row.id, row.ref]));
  const edges = db
    .prepare(
      `SELECT from_id AS "from", to_id AS "to", kind, controls
       FROM edge WHERE status <> 'rejected'`,
    )
    .all();
  const isFortune = (id) => refOf.has(id);
  const memo = new Map();
  return (id) => {
    if (!memo.has(id)) {
      const reached = [
        ...fortunesOf(id, edges, isFortune, { linked: true }).keys(),
      ];
      if (isFortune(id)) reached.unshift(id);
      memo.set(
        id,
        reached.map((fortune) => refOf.get(fortune)),
      );
    }
    return memo.get(id);
  };
}

/**
 * @param {Record<string, any>} row
 * @param {"from" | "to"} side
 * @returns {CandidateEnd}
 */
function end(row, side) {
  return {
    label: row[`${side}Label`],
    kind: row[`${side}Kind`],
    description: row[`${side}Description`],
    category: row[`${side}Category`],
  };
}
