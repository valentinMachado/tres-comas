/**
 * The kinds of `edge`, keyed by the code stored in `edge.kind`. Fixed in code
 * like the categories (CLAUDE.md rule 7): the schema does not check the kind,
 * so whatever writes one asks `isEdgeKind` first. The labels are French, the
 * text people read.
 *
 * A symmetric kind (spouses, siblings) says the same thing both ways, so it is
 * stored once, its ends in a fixed order (`canonicalEnds`).
 *
 * How a kind bears on whose a thing is (`src/shared/ownership.js`):
 * - `holder`: the end the other one belongs to: `from` (the owner, the board
 *   member), `to` (the family a person is a member of), or `kin` (either end:
 *   a relative belongs to the family, followed only from the thing asked
 *   about, never further up).
 * - `belongs`: whether the edge makes a thing the holder's, for the answer to
 *   a question: `always`, `controls` (only when the holder controls it), or
 *   `never` (a board seat links the two, it does not hand over the company).
 *
 * @type {Readonly<Record<string, Readonly<{ label: string, symmetric: boolean,
 *   holder: "from" | "to" | "kin", belongs: "always" | "controls" | "never" }>>>}
 */
export const EDGE_KINDS = Object.freeze({
  owns: Object.freeze({
    label: "possède",
    symmetric: false,
    holder: "from",
    belongs: "controls",
  }),
  member_of: Object.freeze({
    label: "membre de",
    symmetric: false,
    holder: "to",
    belongs: "always",
  }),
  parent_of: Object.freeze({
    label: "parent de",
    symmetric: false,
    holder: "kin",
    belongs: "always",
  }),
  spouse_of: Object.freeze({
    label: "conjoint de",
    symmetric: true,
    holder: "kin",
    belongs: "always",
  }),
  sibling_of: Object.freeze({
    label: "frère ou sœur de",
    symmetric: true,
    holder: "kin",
    belongs: "always",
  }),
  board_of: Object.freeze({
    label: "administrateur de",
    symmetric: false,
    holder: "from",
    belongs: "never",
  }),
});

/**
 * Whether a code names one of the kinds of edge.
 *
 * @param {unknown} code
 * @returns {boolean}
 */
export function isEdgeKind(code) {
  return typeof code === "string" && Object.hasOwn(EDGE_KINDS, code);
}

/**
 * The ends of an edge in the order it is stored and keyed: as given, or for a
 * symmetric kind the smaller first, so "A spouse of B" and "B spouse of A"
 * are one edge. Works on database ids and on curation references alike.
 *
 * @template {number | string} T
 * @param {string} kind
 * @param {T} from
 * @param {T} to
 * @returns {[T, T]}
 */
export function canonicalEnds(kind, from, to) {
  return EDGE_KINDS[kind]?.symmetric && to < from ? [to, from] : [from, to];
}
