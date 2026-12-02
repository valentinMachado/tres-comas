/**
 * The review: the candidate edges Wikidata suggested, shown one at a time,
 * each confirmed with a source pasted by the curator, or rejected. Every
 * answer is written to `curation/` at once, so quitting loses nothing; the
 * database changes only through `importCuration`, run at the end.
 *
 * The prompts are French: the curator reads them, like the players read the
 * site (CLAUDE.md rule 1).
 */

import { CATEGORIES, isCategory } from "../shared/categories.js";
import { EDGE_KINDS } from "../shared/edge-kinds.js";
import {
  edgeKey,
  isSourceUrl,
  readCuration,
  writeCurationFile,
} from "./files.js";
import { importCuration } from "./import.js";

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
  property: "prestige",
  vessel: "prestige",
  person: "family",
});

/**
 * @typedef {object} ReviewIo
 * @property {(question: string) => Promise<string>} ask One line typed by the
 *   curator; a rejection (Ctrl-C, end of input) quits the review.
 * @property {(line: string) => void} print
 * @property {() => string} today The day a decision is taken, `YYYY-MM-DD`.
 */

/**
 * Runs a review over the candidates of a database, writing the decisions to
 * the curation folder `dir`, then imports it into the database.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {string} dir
 * @param {ReviewIo} io
 * @returns {Promise<{ confirmed: number, rejected: number, left: number }>}
 */
export async function review(db, dir, { ask, print, today }) {
  const curation = await readCuration(dir);
  const decided = new Set(curation.edges.map(edgeKey));
  const candidates = candidatesOf(db).filter(
    (candidate) => !decided.has(edgeKey(candidate)),
  );
  const tally = { confirmed: 0, rejected: 0, left: candidates.length };
  const prompt = async (question) => {
    try {
      return (await ask(question)).trim();
    } catch {
      return null;
    }
  };

  print(`${candidates.length} arête(s) candidate(s) à revoir.`);
  for (const [index, candidate] of candidates.entries()) {
    print("");
    print(`[${index + 1}/${candidates.length}] ${describe(candidate)}`);
    const answer = await choose(
      prompt,
      "Confirmer ? (o = oui, n = non, p = passer, q = quitter) ",
      ["o", "n", "p", "q"],
    );
    if (answer === null || answer === "q") break;
    if (answer === "p") continue;

    const decision =
      answer === "n"
        ? rejection(candidate, today())
        : await confirmation(candidate, curation, prompt, today());
    if (decision === null) break;
    curation.edges.push(decision);
    await writeCurationFile(dir, "edges", curation.edges);
    await writeCurationFile(dir, "entities", curation.entities);
    tally[decision.status]++;
    tally.left--;
  }

  const counts = importCuration(db, curation);
  print("");
  print(
    `${tally.confirmed} confirmée(s), ${tally.rejected} rejetée(s), ${tally.left} restante(s). ` +
      `Importé : ${counts.confirmed} confirmée(s) et ${counts.rejected} rejetée(s) en tout.`,
  );
  return tally;
}

/**
 * @typedef {object} Candidate
 * @property {string} from The holder's reference.
 * @property {string} to
 * @property {string} kind
 * @property {string} fromLabel
 * @property {string} toLabel
 * @property {string | null} toKind
 * @property {number | null} share_pct
 * @property {string | null} start_on
 * @property {string | null} end_on
 * @property {string | null} statement
 */

/**
 * The candidate edges, ownership first, then by the holder's name.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @returns {Candidate[]}
 */
function candidatesOf(db) {
  return db
    .prepare(
      `SELECT coalesce(f.qid, f.slug) AS "from", coalesce(t.qid, t.slug) AS "to",
         e.kind, f.label AS fromLabel, t.label AS toLabel, t.kind AS toKind,
         e.share_pct, e.start_on, e.end_on, e.wikidata_statement AS statement
       FROM edge e JOIN entity f ON f.id = e.from_id JOIN entity t ON t.id = e.to_id
       WHERE e.status = 'candidate'
       ORDER BY e.kind <> 'owns', f.label, t.label`,
    )
    .all();
}

/**
 * A candidate in two lines: who, what, whom; then what Wikidata says and
 * where.
 *
 * @param {Candidate} candidate
 * @returns {string}
 */
function describe(candidate) {
  const details = [`${candidate.from} → ${candidate.to}`];
  if (candidate.share_pct != null)
    details.push(`part ${candidate.share_pct} %`);
  if (candidate.start_on) details.push(`depuis ${candidate.start_on}`);
  if (candidate.end_on) details.push(`jusqu'en ${candidate.end_on}`);
  if (candidate.statement) {
    const subject = candidate.statement.split("$")[0];
    details.push(`https://www.wikidata.org/wiki/${subject}`);
  }
  return (
    `${candidate.fromLabel} — ${EDGE_KINDS[candidate.kind].label} → ${candidate.toLabel}\n` +
    `    ${details.join(" · ")}`
  );
}

/**
 * @param {Candidate} candidate
 * @param {string} day
 */
function rejection(candidate, day) {
  const { from, to, kind } = candidate;
  return { from, to, kind, status: "rejected", checked_on: day };
}

/**
 * Asks what a confirmation needs: the source, and for ownership whether it
 * gives control, the share, and the held entity's category when none was
 * decided yet. Null when the curator quits on the way.
 *
 * @param {Candidate} candidate
 * @param {import("./files.js").Curation} curation
 * @param {(question: string) => Promise<string | null>} prompt
 * @param {string} day
 * @returns {Promise<Record<string, unknown> | null>}
 */
async function confirmation(candidate, curation, prompt, day) {
  const { from, to, kind } = candidate;
  let source;
  do {
    source = await prompt("Source (URL, pas Wikidata) : ");
    if (source === null) return null;
  } while (!isSourceUrl(source));
  const decision = { from, to, kind, status: "confirmed" };

  if (kind === "owns") {
    const controls = await choose(prompt, "Contrôle ? (o/n) ", ["o", "n"]);
    if (controls === null) return null;
    decision.controls = controls === "o";
    const known = candidate.share_pct ?? "";
    let share;
    do {
      share = await prompt(`Part en % [${known}] : `);
      if (share === null) return null;
    } while (share !== "" && !isShare(share));
    if (share !== "") decision.share_pct = Number(share.replace(",", "."));

    const category = await askCategory(candidate, curation, prompt);
    if (category === null) return null;
  }
  decision.source_url = source;
  decision.checked_on = day;
  return decision;
}

/**
 * Asks the held entity's category unless `entities.json` already decides
 * it, and records the answer there: a code, or `-` for none (an
 * intermediate holding nobody is asked about). Resolves to null when the
 * curator quits, else to true.
 *
 * @param {Candidate} candidate
 * @param {import("./files.js").Curation} curation
 * @param {(question: string) => Promise<string | null>} prompt
 * @returns {Promise<true | null>}
 */
async function askCategory(candidate, curation, prompt) {
  let entry = curation.entities.find((e) => e.ref === candidate.to);
  if (entry && Object.hasOwn(entry, "category")) return true;
  const suggested = CATEGORY_BY_KIND[candidate.toKind] ?? "";
  const codes = Object.keys(CATEGORIES).join(", ");
  let answer;
  do {
    answer = await prompt(
      `Catégorie de « ${candidate.toLabel} » (${codes}, - = aucune) [${suggested}] : `,
    );
    if (answer === null) return null;
    if (answer === "") answer = suggested;
  } while (answer !== "-" && !isCategory(answer));
  if (!entry) {
    entry = { ref: candidate.to };
    curation.entities.push(entry);
  }
  entry.category = answer === "-" ? null : answer;
  return true;
}

/**
 * Asks until the answer is one of the choices; null when the curator quits.
 *
 * @param {(question: string) => Promise<string | null>} prompt
 * @param {string} question
 * @param {string[]} choices
 * @returns {Promise<string | null>}
 */
async function choose(prompt, question, choices) {
  for (;;) {
    const answer = await prompt(question);
    if (answer === null) return null;
    const lower = answer.toLowerCase();
    if (choices.includes(lower)) return lower;
  }
}

/** @param {string} text */
function isShare(text) {
  const value = Number(text.replace(",", "."));
  return text !== "" && value >= 0 && value <= 100;
}
