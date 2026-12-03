/**
 * The review: the candidate edges Wikidata suggested, shown one at a time,
 * each confirmed with the sources pasted by the curator, each saying what it
 * establishes, or rejected. Every
 * answer is written to `curation/` at once, so quitting loses nothing; the
 * database changes only through `importCuration`, run at the end.
 *
 * The prompts are French: the curator reads them, like the players read the
 * site (CLAUDE.md rule 1).
 */

import { CATEGORIES, isCategory } from "../shared/categories.js";
import { EDGE_KINDS } from "../shared/edge-kinds.js";
import { ESTABLISHABLE, assertedFields } from "../shared/sources.js";
import { CATEGORY_BY_KIND, listCandidates, wikidataUrl } from "./candidates.js";
import { isSourceUrl, readCuration, writeCurationFile } from "./files.js";
import { importCuration } from "./import.js";

/**
 * @typedef {object} ReviewIo
 * @property {(question: string) => Promise<string>} ask One line typed by the
 *   curator; a rejection (Ctrl-C, end of input) quits the review.
 * @property {(line: string) => void} print
 * @property {() => string} today The day a decision is taken, `YYYY-MM-DD`.
 */

/**
 * Runs a review over the candidates of a database, writing the decisions to
 * the curation folder `dir`, then imports it into the database. With
 * `fortune`, only the candidates leading up to that fortune.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 * @param {string} dir
 * @param {ReviewIo} io
 * @param {{ fortune?: string | null }} [options]
 * @returns {Promise<{ confirmed: number, rejected: number, left: number }>}
 */
export async function review(db, dir, { ask, print, today }, options = {}) {
  const curation = await readCuration(dir);
  const candidates = listCandidates(db, curation, options);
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
 * A candidate in two lines: who, what, whom; then what Wikidata says and
 * where.
 *
 * @param {import("./candidates.js").Candidate} candidate
 * @returns {string}
 */
function describe(candidate) {
  const details = [`${candidate.from} → ${candidate.to}`];
  if (candidate.share_pct != null)
    details.push(`part ${candidate.share_pct} %`);
  if (candidate.start_on) details.push(`depuis ${candidate.start_on}`);
  if (candidate.end_on) details.push(`jusqu'en ${candidate.end_on}`);
  if (candidate.statement) details.push(wikidataUrl(candidate.statement));
  return (
    `${candidate.ends.from.label} — ${EDGE_KINDS[candidate.kind].label} → ${candidate.ends.to.label}\n` +
    `    ${details.join(" · ")}`
  );
}

/**
 * @param {import("./candidates.js").Candidate} candidate
 * @param {string} day
 */
function rejection(candidate, day) {
  const { from, to, kind } = candidate;
  return { from, to, kind, status: "rejected", checked_on: day };
}

/**
 * Asks what a confirmation needs: for ownership whether it gives control,
 * the share, and the held entity's category when none was decided yet; then
 * the sources, until each value entered is established by one. Null when the
 * curator quits on the way.
 *
 * @param {import("./candidates.js").Candidate} candidate
 * @param {import("./files.js").Curation} curation
 * @param {(question: string) => Promise<string | null>} prompt
 * @param {string} day
 * @returns {Promise<Record<string, unknown> | null>}
 */
async function confirmation(candidate, curation, prompt, day) {
  const { from, to, kind } = candidate;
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

  const sources = await askSources(
    assertedFields(decision, ESTABLISHABLE.edges),
    prompt,
    day,
  );
  if (sources === null) return null;
  decision.sources = sources;
  return decision;
}

/**
 * Asks the sources of a decision, one URL at a time, each with what it
 * establishes among what the decision asserts: the first establishes all of
 * it unless told otherwise, a later one the fact alone. An empty URL ends the
 * list once every value is established. Null when the curator quits.
 *
 * @param {string[]} asserted
 * @param {(question: string) => Promise<string | null>} prompt
 * @param {string} day
 * @returns {Promise<import("../shared/sources.js").Source[] | null>}
 */
async function askSources(asserted, prompt, day) {
  /** @type {import("../shared/sources.js").Source[]} */
  const sources = [];
  for (;;) {
    const missing = asserted.filter(
      (name) => !sources.some((source) => source.establishes.includes(name)),
    );
    if (sources.length > 0 && missing.length === 0) {
      const url = await prompt("Autre source (URL, vide = fin) : ");
      if (url === null) return null;
      if (url === "") return sources;
      if (!isSourceUrl(url)) continue;
      const establishes = await askEstablishes(asserted, ["fact"], prompt);
      if (establishes === null) return null;
      sources.push({ url, checked_on: day, establishes });
      continue;
    }
    const url = await prompt(
      sources.length === 0
        ? "Source (URL, pas Wikidata) : "
        : `Source de ${missing.join(", ")} (URL) : `,
    );
    if (url === null) return null;
    if (!isSourceUrl(url)) continue;
    const establishes = await askEstablishes(asserted, missing, prompt);
    if (establishes === null) return null;
    sources.push({ url, checked_on: day, establishes });
  }
}

/**
 * Asks what a source establishes, among what the decision asserts, as names
 * separated by commas; an empty answer takes the default. Null when the
 * curator quits.
 *
 * @param {string[]} asserted
 * @param {string[]} fallback
 * @param {(question: string) => Promise<string | null>} prompt
 * @returns {Promise<string[] | null>}
 */
async function askEstablishes(asserted, fallback, prompt) {
  if (asserted.length === 1) return [...asserted];
  for (;;) {
    const answer = await prompt(
      `Ce qu'elle établit (${asserted.join(", ")}) [${fallback.join(", ")}] : `,
    );
    if (answer === null) return null;
    if (answer === "") return [...fallback];
    const names = [
      ...new Set(
        answer
          .split(",")
          .map((name) => name.trim())
          .filter(Boolean),
      ),
    ];
    if (names.length > 0 && names.every((name) => asserted.includes(name))) {
      return names;
    }
  }
}

/**
 * Asks the held entity's category unless `entities.json` already decides
 * it, and records the answer there: a code, or `-` for none (an
 * intermediate holding nobody is asked about). Resolves to null when the
 * curator quits, else to true.
 *
 * @param {import("./candidates.js").Candidate} candidate
 * @param {import("./files.js").Curation} curation
 * @param {(question: string) => Promise<string | null>} prompt
 * @returns {Promise<true | null>}
 */
async function askCategory(candidate, curation, prompt) {
  let entry = curation.entities.find((e) => e.ref === candidate.to);
  if (entry && Object.hasOwn(entry, "category")) return true;
  const suggested = CATEGORY_BY_KIND[candidate.ends.to.kind] ?? "";
  const codes = Object.keys(CATEGORIES).join(", ");
  let answer;
  do {
    answer = await prompt(
      `Catégorie de « ${candidate.ends.to.label} » (${codes}, - = aucune) [${suggested}] : `,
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
