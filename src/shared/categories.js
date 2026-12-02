/**
 * The game's categories of possession, keyed by the code stored in
 * `entity.category`. Fixed in code rather than in the database so the server,
 * the page and the tests read one table (CLAUDE.md rule 7); the labels are the
 * text the players see, in French.
 *
 * @type {Readonly<Record<string, Readonly<{ label: string, hint?: string }>>>}
 */
export const CATEGORIES = Object.freeze({
  media: Object.freeze({ label: "Médias" }),
  luxury: Object.freeze({ label: "Luxe et mode" }),
  retail: Object.freeze({ label: "Distribution" }),
  sport: Object.freeze({ label: "Sport" }),
  wine: Object.freeze({ label: "Vins et spiritueux" }),
  art: Object.freeze({ label: "Art et fondations" }),
  prestige: Object.freeze({
    label: "Immobilier et prestige",
    hint: "Châteaux, hôtels, yachts notoires",
  }),
  industry: Object.freeze({ label: "Industrie et services" }),
  food: Object.freeze({ label: "Agroalimentaire" }),
  finance: Object.freeze({ label: "Finance" }),
  family: Object.freeze({ label: "La famille" }),
});

/**
 * Whether a code names one of the categories. The database does not check it
 * (a new category would then need a table rebuild), so whatever writes
 * `entity.category` asks here first.
 *
 * @param {unknown} code
 * @returns {boolean}
 */
export function isCategory(code) {
  return typeof code === "string" && Object.hasOwn(CATEGORIES, code);
}
