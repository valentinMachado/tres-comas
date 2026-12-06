/**
 * The sources of a fact, as on Wikipedia: a fact (an edge, a fortune, an
 * estimate, a figure) carries a list of sources, and each source says what it
 * establishes: the fact itself (`FACT`) and the fields of the fact it states
 * (a share, a start date, control…). One page often states the holding and
 * another the share; the answer then cites each value to its own source.
 *
 * The list's order is the citation's number: the first source is [1].
 * Pure, so the validation of `curation/`, the server and the page read a
 * source the same way.
 */

/** What a source establishes when it states the fact itself. */
export const FACT = "fact";

/**
 * What a source may establish, by the `curation/` file its fact is in: the
 * fact, and the fields of an entry that state something a source must back.
 *
 * A figure's amount is its fact: the source that states it establishes the
 * fact, and nothing else is to back. A price's currency goes with its
 * amount.
 *
 * @type {Readonly<Record<"edges" | "fortunes" | "estimates" | "figures", ReadonlyArray<string>>>}
 */
export const ESTABLISHABLE = Object.freeze({
  edges: Object.freeze([
    FACT,
    "controls",
    "share_pct",
    "start_on",
    "end_on",
    "price_amount",
  ]),
  fortunes: Object.freeze([FACT]),
  estimates: Object.freeze([FACT, "amount_eur", "amount_usd", "rank"]),
  figures: Object.freeze([FACT]),
});

/**
 * A source of a fact.
 *
 * @typedef {object} Source
 * @property {string} url
 * @property {string} checked_on The day it was last read, `YYYY-MM-DD`.
 * @property {string[]} establishes `FACT` and the fields it states.
 * @property {string | null} [title] Its name as a reader cites it (« Le Monde »).
 * @property {string | null} [published_on] When it was published, maybe only
 *   the year or the month.
 */

/**
 * What an entry asserts, that a source must establish: the fact, and each of
 * the given fields the entry states. A field states something when it holds
 * a value; `false` (no control) and `null` (still so) state nothing to back.
 *
 * @param {Record<string, unknown>} entry
 * @param {ReadonlyArray<string>} establishable
 * @returns {string[]}
 */
export function assertedFields(entry, establishable) {
  return establishable.filter(
    (field) =>
      field === FACT || (entry[field] != null && entry[field] !== false),
  );
}

/**
 * The numbers of the sources establishing a field, from 1, in their order.
 *
 * @param {ReadonlyArray<Source>} sources
 * @param {string} field
 * @returns {number[]}
 */
export function citationsOf(sources, field) {
  return sources.flatMap((source, index) =>
    source.establishes.includes(field) ? [index + 1] : [],
  );
}

/**
 * A field's value when one of the sources establishes it, else null: a value
 * no source backs (a share kept from Wikidata) never reaches a player
 * (CLAUDE.md rule 9).
 *
 * @template T
 * @param {ReadonlyArray<Source>} sources
 * @param {string} field
 * @param {T} value
 * @returns {T | null}
 */
export function sourcedValue(sources, field, value) {
  return sources.some((source) => source.establishes.includes(field))
    ? value
    : null;
}
