/**
 * The figures an entity may carry (a company's revenue, a medium's
 * circulation…), keyed by the code stored in `figure.measure`, in the order
 * the panel lists them. Fixed in code like the categories (CLAUDE.md
 * rule 7): the crawl, the curation's validation, the server and the page
 * read the same table.
 *
 * - `label`: French, the words people read;
 * - `unit`: `money`, an amount in the currency the source states (never
 *   converted: a converted figure is one no source states); `count`, a
 *   number of people or copies; `percent`, from 0 to 100;
 * - `property`: the Wikidata property the crawl proposes candidates from,
 *   or null for a figure only the curation enters (numbers checked on the
 *   Wikidata API on 2026-12-06).
 *
 * @type {Readonly<Record<string, Readonly<{ label: string,
 *   unit: "money" | "count" | "percent", property: string | null }>>>}
 */
export const MEASURES = Object.freeze({
  revenue: Object.freeze({
    label: "Chiffre d'affaires",
    unit: "money",
    property: "P2139",
  }),
  net_income: Object.freeze({
    label: "Résultat net",
    unit: "money",
    property: "P2295",
  }),
  employees: Object.freeze({
    label: "Effectifs",
    unit: "count",
    property: "P1128",
  }),
  market_cap: Object.freeze({
    label: "Capitalisation boursière",
    unit: "money",
    property: "P2226",
  }),
  equity: Object.freeze({
    label: "Fonds propres",
    unit: "money",
    property: "P2137",
  }),
  share_capital: Object.freeze({
    label: "Capital social",
    unit: "money",
    property: null,
  }),
  audience_share: Object.freeze({
    label: "Part d'audience",
    unit: "percent",
    property: null,
  }),
  circulation: Object.freeze({
    label: "Diffusion",
    unit: "count",
    property: null,
  }),
});

/**
 * Whether a code names one of the measures.
 *
 * @param {unknown} code
 * @returns {boolean}
 */
export function isMeasure(code) {
  return typeof code === "string" && Object.hasOwn(MEASURES, code);
}

/**
 * The currencies an amount may be stated in, by ISO 4217 code, with the
 * symbol a French reader knows it by. A currency missing here is refused
 * by the curation and skipped by the crawl rather than shown as a bare
 * code nobody checked.
 *
 * @type {Readonly<Record<string, Readonly<{ symbol: string }>>>}
 */
export const CURRENCIES = Object.freeze({
  EUR: Object.freeze({ symbol: "€" }),
  USD: Object.freeze({ symbol: "$" }),
  GBP: Object.freeze({ symbol: "£" }),
  CHF: Object.freeze({ symbol: "CHF" }),
  CAD: Object.freeze({ symbol: "$ CA" }),
  AUD: Object.freeze({ symbol: "$ AU" }),
  HKD: Object.freeze({ symbol: "$ HK" }),
  SGD: Object.freeze({ symbol: "$ SG" }),
  JPY: Object.freeze({ symbol: "¥" }),
  CNY: Object.freeze({ symbol: "yuans" }),
  INR: Object.freeze({ symbol: "roupies" }),
  BRL: Object.freeze({ symbol: "réaux" }),
  DKK: Object.freeze({ symbol: "couronnes danoises" }),
  NOK: Object.freeze({ symbol: "couronnes norvégiennes" }),
  SEK: Object.freeze({ symbol: "couronnes suédoises" }),
});

/**
 * Whether a code names one of the currencies.
 *
 * @param {unknown} code
 * @returns {boolean}
 */
export function isCurrency(code) {
  return typeof code === "string" && Object.hasOwn(CURRENCIES, code);
}

/**
 * What each unit of `MEASURES` asks of a figure: whether it is stated in a
 * currency, and which amounts it takes (a loss is a negative amount of
 * money; a count is whole).
 *
 * @type {Readonly<Record<string, Readonly<{ currency: boolean,
 *   fits: (amount: number) => boolean }>>>}
 */
export const UNITS = Object.freeze({
  money: Object.freeze({ currency: true, fits: () => true }),
  count: Object.freeze({
    currency: false,
    fits: (amount) => Number.isInteger(amount) && amount >= 0,
  }),
  percent: Object.freeze({
    currency: false,
    fits: (amount) => amount >= 0 && amount <= 100,
  }),
});

/**
 * Whether an amount fits a measure's unit (`UNITS`).
 *
 * @param {string} measure A code of `MEASURES`.
 * @param {unknown} amount
 * @returns {boolean}
 */
export function fitsMeasure(measure, amount) {
  const unit = UNITS[MEASURES[measure]?.unit];
  return (
    unit !== undefined &&
    typeof amount === "number" &&
    Number.isFinite(amount) &&
    unit.fits(amount)
  );
}

/**
 * Whether a measure is stated in a currency.
 *
 * @param {string} measure A code of `MEASURES`.
 * @returns {boolean}
 */
export function hasCurrency(measure) {
  return UNITS[MEASURES[measure]?.unit]?.currency === true;
}
