/**
 * Facts as players read them, in French: dates, shares, the site a source is
 * on. Pure, so the page and the tests (and later the mindmap) word a fact the
 * same way.
 */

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
 * A share in French: `48` → « 48 % », `12.5` → « 12,5 % ».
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
 * « 850 M€ » below; « 171 Md$ » in dollars.
 *
 * @param {number} amount
 * @param {"€" | "$"} [currency]
 * @returns {string}
 */
export function frenchAmount(amount, currency = "€") {
  const [value, unit] =
    amount >= 1e9 ? [amount / 1e9, "Md"] : [amount / 1e6, "M"];
  const rounded = Math.round(value * 10) / 10;
  return `${String(rounded).replace(".", ",")}${NNBSP}${unit}${currency}`;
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
