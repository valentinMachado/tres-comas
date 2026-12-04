/**
 * The categories of what the database holds, keyed by the code stored in
 * `entity.category`. Fixed in code rather than in the database so the server,
 * the page and the tests read one table (CLAUDE.md rule 7); the labels are the
 * text the players see, in French.
 *
 * Most name a possession in its own right. Those with `possession: false`
 * name a link of a chain instead (a holding, a group above its companies):
 * kept and sourced like any entity, drawn by the mindmap, but neither asked by
 * the quiz nor counted among a fortune's possessions. Whether the quiz should
 * ask them is to be decided once the mindmap is done (2026-12-04).
 *
 * @type {Readonly<Record<string, Readonly<{ label: string, hint?: string,
 *   possession?: false }>>>}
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
  holding: Object.freeze({
    label: "Holdings",
    hint: "Sociétés qui ne font que porter des parts",
    possession: false,
  }),
  group: Object.freeze({
    label: "Groupes",
    hint: "Têtes de groupe au-dessus de leurs sociétés",
    possession: false,
  }),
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

/**
 * Whether a code names a category of possessions in their own right: what the
 * quiz asks about, the rules screen offers and a fortune's count includes.
 * Null (no category yet) and a link of a chain are not.
 *
 * @param {unknown} code
 * @returns {boolean}
 */
export function isPossessionCategory(code) {
  return isCategory(code) && CATEGORIES[code].possession !== false;
}
