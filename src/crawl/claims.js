import { IMAGE_KINDS } from "../shared/image-kinds.js";
import { MEASURES, fitsMeasure, hasCurrency } from "../shared/measures.js";

/**
 * Reading Wikidata entities, as `wbgetentities` returns them
 * (`formatversion=2`), into what the database stores: an entity's identity,
 * the candidate edges and figures its statements suggest, and its Commons
 * images. Pure: no network, no
 * database.
 */

/**
 * The Wikidata properties the crawl turns into candidate edges, keyed by
 * property (CLAUDE.md rule 7). `holder` says which end the edge starts from:
 * `subject` when the entity carrying the statement holds the value ("Q1 owner
 * of Q2"), `value` when the value holds the subject ("Q2 owned by Q1"). A
 * symmetric kind has no holder.
 *
 * @type {Readonly<Record<string, Readonly<{ kind: string, holder: "subject" | "value" | null }>>>}
 */
export const EDGE_PROPERTIES = Object.freeze({
  P127: Object.freeze({ kind: "owns", holder: "value" }), // owned by
  P749: Object.freeze({ kind: "owns", holder: "value" }), // parent organization
  P355: Object.freeze({ kind: "owns", holder: "subject" }), // subsidiary
  P1830: Object.freeze({ kind: "owns", holder: "subject" }), // owner of
  P22: Object.freeze({ kind: "parent_of", holder: "value" }), // father
  P25: Object.freeze({ kind: "parent_of", holder: "value" }), // mother
  P40: Object.freeze({ kind: "parent_of", holder: "subject" }), // child
  P26: Object.freeze({ kind: "spouse_of", holder: null }), // spouse
  P3373: Object.freeze({ kind: "sibling_of", holder: null }), // sibling
});

/**
 * The `entity.kind` for a Wikidata class (P31, "instance of"). An entity whose
 * classes are all missing here is `other`; its kind only helps the review
 * suggest a category, and `curation/entities.json` can set it.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const KIND_BY_CLASS = Object.freeze({
  Q5: "person", // human
  Q8436: "family",
  Q11032: "media", // newspaper
  Q1110794: "media", // daily newspaper
  Q41298: "media", // magazine
  Q1002697: "media", // periodical
  Q1616075: "media", // television station
  Q15265344: "media", // broadcaster
  Q2001305: "media", // television channel
  Q561068: "media", // specialty channel
  Q1254874: "media", // television network
  Q14350: "media", // radio station
  Q1153191: "media", // online newspaper
  Q1076968: "media", // digital media
  Q340169: "media", // mass media
  Q476028: "club", // association football club
  Q4830453: "company", // business
  Q783794: "company",
  Q891723: "company", // public company
  Q6881511: "company", // enterprise
  Q219577: "company", // holding company
  Q2085381: "company", // publisher
  Q431289: "brand",
  Q167270: "brand", // trademark
  Q157031: "foundation",
  Q2668072: "collection",
  Q156362: "estate", // winery
  Q23413: "property", // castle
  Q751876: "property", // château
  Q27686: "property", // hotel
  Q455403: "property", // palace
  Q1365179: "property", // hôtel particulier
  Q3950: "property", // villa
  Q170173: "vessel", // yacht
  Q3305213: "artwork", // painting
  Q253623: "patent",
  Q43305660: "patent", // United States patent
});

/**
 * The kinds the review never proposes, though the crawl stores them: Wikidata
 * says a patent is "owned by" its applicant, by the hundred for L'Oréal or
 * ArcelorMittal, and no player is ever asked about one.
 *
 * @type {readonly string[]}
 */
export const IGNORED_KINDS = Object.freeze(["patent"]);

const START = "P580";
const END = "P582";
const PROPORTION = "P1107";
const INCEPTION = "P571";
const INSTANCE_OF = "P31";
const PERCENT_UNIT = "http://www.wikidata.org/entity/Q11229";
const POINT_IN_TIME = "P585";
const REFERENCE_URL = "P854";
const ENTITY_PREFIX = "http://www.wikidata.org/entity/";

/**
 * The currency of an amount by Wikidata's unit item, as an ISO code of
 * `CURRENCIES` (codes read from each item's P498 on 2026-12-06). An amount
 * in another unit is skipped: no figure is shown in a currency nobody
 * checked.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const CURRENCY_BY_UNIT = Object.freeze({
  Q4916: "EUR",
  Q4917: "USD",
  Q25224: "GBP",
  Q25344: "CHF",
  Q1104069: "CAD",
  Q259502: "AUD",
  Q31015: "HKD",
  Q190951: "SGD",
  Q8146: "JPY",
  Q39099: "CNY",
  Q80524: "INR",
  Q173117: "BRL",
  Q25417: "DKK",
  Q132643: "NOK",
  Q122922: "SEK",
});

/** The units Wikidata gives a plain count: none, or the item "1" (Q199). */
const COUNT_UNITS = new Set(["1", `${ENTITY_PREFIX}Q199`]);

/**
 * @typedef {object} Identity What the crawl writes into `entity`.
 * @property {string} qid
 * @property {string} kind
 * @property {string} label
 * @property {string | null} description
 * @property {string | null} inception
 */

/**
 * An entity's identity: its French label and description (else `mul`, else
 * English, else its QID: `textOf`), its kind from its classes, and
 * its inception date.
 *
 * @param {any} entity A `wbgetentities` entity.
 * @returns {Identity}
 */
export function identityOf(entity) {
  const classes = statementsOf(entity, INSTANCE_OF).map(itemOf);
  const kindClass = classes.find((qid) => Object.hasOwn(KIND_BY_CLASS, qid));
  const [inception] = statementsOf(entity, INCEPTION)
    .map((statement) => timeOf(statement.mainsnak))
    .filter(Boolean);
  return {
    qid: entity.id,
    kind: kindClass ? KIND_BY_CLASS[kindClass] : "other",
    label: textOf(entity.labels) ?? entity.id,
    description: textOf(entity.descriptions),
    inception: inception ?? null,
  };
}

/**
 * @typedef {object} CandidateEdge An edge as Wikidata suggests it, its ends
 *   by QID.
 * @property {string} from
 * @property {string} to
 * @property {string} kind
 * @property {number | null} share_pct
 * @property {string | null} start_on
 * @property {string | null} end_on
 * @property {string} statement The Wikidata statement id.
 * @property {string} property
 */

/**
 * The candidate edges an entity's statements suggest, one per statement of a
 * property in `EDGE_PROPERTIES` whose value is an item. Deprecated statements
 * are skipped: Wikidata itself marks them wrong.
 *
 * @param {any} entity A `wbgetentities` entity.
 * @returns {CandidateEdge[]}
 */
export function edgesOf(entity) {
  const edges = [];
  for (const [property, { kind, holder }] of Object.entries(EDGE_PROPERTIES)) {
    for (const statement of statementsOf(entity, property)) {
      const value = itemOf(statement);
      if (!value || value === entity.id) continue;
      const [from, to] =
        holder === "value" ? [value, entity.id] : [entity.id, value];
      edges.push({
        from,
        to,
        kind,
        share_pct: shareOf(statement),
        start_on: qualifierTime(statement, START),
        end_on: qualifierTime(statement, END),
        statement: statement.id,
        property,
      });
    }
  }
  return edges;
}

/**
 * @typedef {object} CandidateFigure A figure as Wikidata states it.
 * @property {string} measure A code of `MEASURES`.
 * @property {string} period The point in time it stands for, cut at its
 *   precision (`timeOf`).
 * @property {number} amount
 * @property {string | null} currency An ISO code for an amount of money.
 * @property {string} statement The Wikidata statement id.
 * @property {string | null} reference_url The first page the statement
 *   cites: where the review looks first, never itself a source.
 */

/**
 * The figures an entity's statements give, one per measure with a Wikidata
 * property: the latest period only, among the preferred statements when
 * there are any. A statement without a point in time, or whose unit is not
 * a known currency (money) or a plain number (count), gives none: a figure
 * is dated and its currency read, or it is not proposed.
 *
 * @param {any} entity A `wbgetentities` entity.
 * @returns {CandidateFigure[]}
 */
export function figuresOf(entity) {
  const figures = [];
  for (const [measure, { property }] of Object.entries(MEASURES)) {
    if (!property) continue;
    const read = statementsOf(entity, property)
      .map((statement) => ({ statement, figure: figureOf(measure, statement) }))
      .filter(({ figure }) => figure !== null);
    const preferred = read.filter(
      ({ statement }) => statement.rank === "preferred",
    );
    const latest = (preferred.length > 0 ? preferred : read).reduce(
      (best, next) =>
        best === null || next.figure.period > best.figure.period ? next : best,
      null,
    );
    if (latest) figures.push(latest.figure);
  }
  return figures;
}

/**
 * One statement of a measure's property as a figure, or null when it is not
 * dated, its amount does not fit the measure, or its unit is not one the
 * measure takes.
 *
 * @param {string} measure
 * @param {any} statement
 * @returns {CandidateFigure | null}
 */
function figureOf(measure, statement) {
  const snak = statement.mainsnak;
  if (snak?.snaktype !== "value") return null;
  const { amount, unit } = snak.datavalue?.value ?? {};
  const value = Number(amount);
  if (amount == null || !fitsMeasure(measure, value)) return null;
  let currency = null;
  if (hasCurrency(measure)) {
    const item = String(unit ?? "").replace(ENTITY_PREFIX, "");
    currency = CURRENCY_BY_UNIT[item] ?? null;
    if (currency === null) return null;
  } else if (!COUNT_UNITS.has(unit ?? "1")) {
    return null;
  }
  const period = qualifierTime(statement, POINT_IN_TIME);
  if (!period) return null;
  return {
    measure,
    period,
    amount: value,
    currency,
    statement: statement.id,
    reference_url: referenceUrlOf(statement),
  };
}

/**
 * The first reference URL (P854) a statement's references give, or null.
 *
 * @param {any} statement
 * @returns {string | null}
 */
function referenceUrlOf(statement) {
  for (const reference of statement.references ?? []) {
    for (const snak of reference.snaks?.[REFERENCE_URL] ?? []) {
      const url = snak?.snaktype === "value" ? snak.datavalue?.value : null;
      if (typeof url === "string" && /^https?:\/\//.test(url)) return url;
    }
  }
  return null;
}

/**
 * @typedef {object} ImageClaim
 * @property {string} kind An `IMAGE_KINDS` code.
 * @property {string} file The Commons file name, as Wikidata gives it
 *   (`Le Monde logo.svg`, without `File:`).
 */

/**
 * The Commons file of each kind of image Wikidata gives an entity (the
 * kinds with a `property`): one per kind, from the statement Wikidata ranks
 * preferred, else the first one.
 *
 * @param {any} entity A `wbgetentities` entity.
 * @returns {ImageClaim[]}
 */
export function imagesOf(entity) {
  const images = [];
  for (const [kind, { property }] of Object.entries(IMAGE_KINDS)) {
    if (!property) continue;
    const files = statementsOf(entity, property)
      .toSorted(
        (a, b) =>
          Number(b.rank === "preferred") - Number(a.rank === "preferred"),
      )
      .map((statement) => statement.mainsnak)
      .filter((snak) => snak?.snaktype === "value")
      .map((snak) => snak.datavalue?.value)
      .filter((value) => typeof value === "string" && value.trim() !== "");
    if (files.length > 0) images.push({ kind, file: files[0] });
  }
  return images;
}

/**
 * The statements of one property that are not deprecated.
 *
 * @param {any} entity
 * @param {string} property
 * @returns {any[]}
 */
function statementsOf(entity, property) {
  return (entity.claims?.[property] ?? []).filter(
    (statement) => statement.rank !== "deprecated",
  );
}

/**
 * The QID a statement's value names, or null for a value that is not an item
 * ("unknown value", "no value", a string).
 *
 * @param {any} statement
 * @returns {string | null}
 */
function itemOf(statement) {
  const snak = statement.mainsnak;
  if (snak?.snaktype !== "value") return null;
  const id = snak.datavalue?.value?.id;
  return typeof id === "string" && /^Q\d+$/.test(id) ? id : null;
}

/**
 * A text in French, else the one for every language (`mul`, where Wikidata
 * keeps most people's names), else English, from a `labels` or
 * `descriptions` map.
 *
 * @param {Record<string, { value: string }> | undefined} texts
 * @returns {string | null}
 */
function textOf(texts) {
  return texts?.fr?.value ?? texts?.mul?.value ?? texts?.en?.value ?? null;
}

/**
 * A Wikidata time as an ISO date cut at its precision: `1984` (year),
 * `1984-05` (month) or `1984-05-12` (day). Null for a vaguer precision, a
 * year before the common era, or a snak without a value.
 *
 * @param {any} snak
 * @returns {string | null}
 */
export function timeOf(snak) {
  if (snak?.snaktype !== "value") return null;
  const { time, precision } = snak.datavalue?.value ?? {};
  const match = /^\+(\d{4,})-(\d{2})-(\d{2})T/.exec(time ?? "");
  if (!match || precision < 9) return null;
  const [, year, month, day] = match;
  if (precision === 9) return year;
  if (precision === 10) return `${year}-${month}`;
  return `${year}-${month}-${day}`;
}

/**
 * The first dated value of a statement's qualifier.
 *
 * @param {any} statement
 * @param {string} property
 * @returns {string | null}
 */
function qualifierTime(statement, property) {
  for (const snak of statement.qualifiers?.[property] ?? []) {
    const time = timeOf(snak);
    if (time) return time;
  }
  return null;
}

/**
 * The share a statement's "proportion" qualifier gives, as a percentage:
 * Wikidata stores a fraction (0.47), or a number with the unit "percent".
 * Null when absent or out of range.
 *
 * @param {any} statement
 * @returns {number | null}
 */
function shareOf(statement) {
  const snak = statement.qualifiers?.[PROPORTION]?.[0];
  if (snak?.snaktype !== "value") return null;
  const { amount, unit } = snak.datavalue?.value ?? {};
  const value = Number(amount);
  if (!Number.isFinite(value)) return null;
  const pct = unit === PERCENT_UNIT ? value : value * 100;
  return pct >= 0 && pct <= 100 ? Math.round(pct * 100) / 100 : null;
}

/**
 * The title of an entity's French Wikipedia article, where the crawl looks
 * for an image when Wikidata gives none; null without one.
 *
 * @param {any} entity A `wbgetentities` entity asked with its `frwiki`
 *   sitelink.
 * @returns {string | null}
 */
export function articleOf(entity) {
  const title = entity?.sitelinks?.frwiki?.title;
  return typeof title === "string" && title.trim() !== "" ? title : null;
}
