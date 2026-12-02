/**
 * The kinds of `edge`, keyed by the code stored in `edge.kind`. Fixed in code
 * like the categories (CLAUDE.md rule 7): the schema does not check the kind,
 * so whatever writes one asks `isEdgeKind` first. The labels are French, the
 * text people read.
 *
 * A symmetric kind (spouses, siblings) says the same thing both ways, so it is
 * stored once, its ends in a fixed order (`canonicalEnds`).
 *
 * @type {Readonly<Record<string, Readonly<{ label: string, symmetric: boolean }>>>}
 */
export const EDGE_KINDS = Object.freeze({
  owns: Object.freeze({ label: "possède", symmetric: false }),
  member_of: Object.freeze({ label: "membre de", symmetric: false }),
  parent_of: Object.freeze({ label: "parent de", symmetric: false }),
  spouse_of: Object.freeze({ label: "conjoint de", symmetric: true }),
  sibling_of: Object.freeze({ label: "frère ou sœur de", symmetric: true }),
  board_of: Object.freeze({ label: "administrateur de", symmetric: false }),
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
