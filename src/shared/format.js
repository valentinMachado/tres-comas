/**
 * Facts as players read them, in French: dates, shares, the site a source is
 * on. Pure, so the page and the tests (and later the mindmap) word a fact the
 * same way.
 */

import { CURRENCIES, MEASURES } from "./measures.js";

const MONTHS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

/** The narrow no-break space French puts before `%`. */
const NNBSP = " ";

/**
 * A date of the database in words: a full day (`2026-12-01` → « 1er décembre
 * 2026 »), a month (`2007-05` → « mai 2007 ») or a year (`2007`). Anything
 * else is returned as it is.
 *
 * @param {string} iso
 * @returns {string}
 */
export function frenchDate(iso) {
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(iso);
  if (!match) return iso;
  const [, year, month, day] = match;
  const monthName = month && MONTHS[Number(month) - 1];
  if (month && !monthName) return iso;
  if (!month) return year;
  if (!day) return `${monthName} ${year}`;
  const dayNumber = Number(day);
  return `${dayNumber === 1 ? "1er" : dayNumber} ${monthName} ${year}`;
}

/**
 * The period a figure stands for, after its value: a year or a month
 * (« en 2024 », « en juin 2024 »), or the day accounts are closed
 * (« au 31 décembre 2024 »).
 *
 * @param {string} period
 * @returns {string}
 */
export function frenchPeriod(period) {
  const words = frenchDate(period);
  return /^\d{4}-\d{2}-\d{2}$/.test(period) ? `au ${words}` : `en ${words}`;
}

/**
 * A share in French:`48` → « 48 % », `12.5` → « 12,5 % ».
 *
 * @param {number} pct
 * @returns {string}
 */
export function frenchShare(pct) {
  return `${String(pct).replace(".", ",")}${NNBSP}%`;
}

/**
 * The site a source is on, as a reader names it (`www.lemonde.fr` →
 * `lemonde.fr`), or null when the URL is not http or https. The page links
 * only such a URL.
 *
 * @param {string} url
 * @returns {string | null}
 */
export function sourceSite(url) {
  const match = /^https?:\/\/(?:www\.)?([^/:?#@\s]+)(?=[/:?#]|$)/i.exec(url);
  return match ? match[1].toLowerCase() : null;
}

/**
 * An amount as a ranking words it: « 12,3 Md€ » from a billion up,
 * « 850 M€ » from a million, « 37 000 € » below; « 171 Md$ » in dollars,
 * « −1,2 Md€ » for a loss.
 *
 * @param {number} amount
 * @param {string} [currency] Its symbol (`CURRENCIES`).
 * @returns {string}
 */
export function frenchAmount(amount, currency = "€") {
  const sign = amount < 0 ? "−" : "";
  const size = Math.abs(amount);
  if (size < 1e6) return `${sign}${frenchNumber(size)}${NNBSP}${currency}`;
  const [value, unit] = size >= 1e9 ? [size / 1e9, "Md"] : [size / 1e6, "M"];
  const rounded = Math.round(value * 10) / 10;
  const symbol = currency.length === 1 ? currency : `${NNBSP}${currency}`;
  return `${sign}${String(rounded).replace(".", ",")}${NNBSP}${unit}${symbol}`;
}

/**
 * A number in French, its thousands apart: `12300` → « 12 300 »,
 * `2.5` → « 2,5 ».
 *
 * @param {number} value
 * @returns {string}
 */
export function frenchNumber(value) {
  const [whole, decimals] = String(Math.abs(value)).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, NNBSP);
  return `${value < 0 ? "−" : ""}${grouped}${decimals ? `,${decimals}` : ""}`;
}

/**
 * A figure in French, as its measure's unit words it (`MEASURES`): an
 * amount with its currency, a count, a percentage.
 *
 * @param {{ measure: string, amount: number, currency: string | null }} figure
 * @returns {string}
 */
export function frenchFigure({ measure, amount, currency }) {
  const unit = MEASURES[measure]?.unit;
  if (unit === "money") {
    return frenchAmount(amount, CURRENCIES[currency]?.symbol ?? currency);
  }
  if (unit === "percent") return frenchShare(amount);
  return frenchNumber(amount);
}

/**
 * The Wikidata page of an entity named by its QID, or null for one named by
 * a slug (Wikidata lacks it).
 *
 * @param {string} ref
 * @returns {string | null}
 */
export function wikidataUrl(ref) {
  return /^Q\d+$/.test(ref) ? `https://www.wikidata.org/wiki/${ref}` : null;
}
