/**
 * The files of `curation/`: what people decided by hand, versioned in git
 * (management's design, "JSON versionné"). The crawl imports them into SQLite
 * on every run, so a rebuilt database finds every decision again; the review
 * CLI writes them. Keys are English, texts French.
 *
 * An entity is referred to by a **reference**: its QID (`Q90`), or for an
 * entity Wikidata lacks, the slug `curation/entities.json` gives it.
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isCategory } from "../shared/categories.js";
import { canonicalEnds, isEdgeKind } from "../shared/edge-kinds.js";
import { IMAGE_KINDS, isImageKind } from "../shared/image-kinds.js";
import {
  MEASURES,
  fitsMeasure,
  hasCurrency,
  isCurrency,
  isMeasure,
} from "../shared/measures.js";
import { ESTABLISHABLE, FACT, assertedFields } from "../shared/sources.js";

/** The repository's `curation/` folder. */
export const CURATION_DIR = fileURLToPath(
  new URL("../../curation/", import.meta.url),
);

/**
 * The files, keyed by the name the code uses for their list.
 *
 * @type {Readonly<{ fortunes: string, entities: string, edges: string,
 *   estimates: string, figures: string }>}
 */
export const CURATION_FILES = Object.freeze({
  fortunes: "fortunes.json",
  entities: "entities.json",
  edges: "edges.json",
  estimates: "estimates.json",
  figures: "figures.json",
});

/**
 * @typedef {object} Curation
 * @property {any[]} fortunes
 * @property {any[]} entities
 * @property {any[]} edges
 * @property {any[]} estimates
 * @property {any[]} figures
 */

/**
 * Reads the files of a curation folder; a missing file is an empty
 * list. Not validated: see `validateCuration`.
 *
 * @param {string} [dir]
 * @returns {Promise<Curation>}
 */
export async function readCuration(dir = CURATION_DIR) {
  const curation = /** @type {Curation} */ ({});
  for (const [name, file] of Object.entries(CURATION_FILES)) {
    let text;
    try {
      text = await readFile(path.join(dir, file), "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      text = "[]";
    }
    try {
      curation[name] = JSON.parse(text);
    } catch (error) {
      throw new Error(`curation/${file}: ${error.message}`, { cause: error });
    }
  }
  return curation;
}

/**
 * Writes one file of a curation folder, as Prettier would format it.
 *
 * @param {string} dir
 * @param {keyof typeof CURATION_FILES} name
 * @param {any[]} list
 */
export async function writeCurationFile(dir, name, list) {
  await writeFile(path.join(dir, CURATION_FILES[name]), curationJson(list));
}

/** Prettier's line width, which a list of plain values is kept within. */
const PRINT_WIDTH = 80;

/** A list of plain values (no object, no list), as `JSON.stringify` spreads it. */
const PLAIN_LIST =
  /^( *)(.*)\[\n((?: *(?:"(?:[^"\\\n]|\\.)*"|[-\d.eE+]+|true|false|null),?\n)+) *\]/gm;

/**
 * A curation file's text as Prettier formats it: `JSON.stringify`'s, but
 * with a list of plain values (`["fact", "share_pct"]`) on one line when it
 * fits, as Prettier puts it.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function curationJson(value) {
  const text = JSON.stringify(value, null, 2).replace(
    PLAIN_LIST,
    (whole, indent, head, items) => {
      const values = items
        .split("\n")
        .map((item) => item.trim())
        .filter(Boolean);
      const line = `${indent}${head}[${values.join(" ")}]`;
      return line.length <= PRINT_WIDTH ? line : whole;
    },
  );
  return `${text}\n`;
}

/**
 * Whether a reference is a QID rather than a slug.
 *
 * @param {string} ref
 * @returns {boolean}
 */
export function isQid(ref) {
  return /^Q[1-9]\d*$/.test(ref);
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const PARTIAL_DATE = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;

/**
 * Whether a text is a full day, `YYYY-MM-DD`, as `checked_on` requires.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isDay(value) {
  return typeof value === "string" && DAY.test(value);
}

/**
 * Whether a URL may stand as a source: http(s), and not Wikidata, which is
 * where the candidates come from and so cannot confirm them.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isSourceUrl(value) {
  if (typeof value !== "string") return false;
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    (url.protocol === "https:" || url.protocol === "http:") &&
    url.hostname !== "www.wikidata.org" &&
    url.hostname !== "wikidata.org"
  );
}

/**
 * The key of a figure decision: one entry per entity, measure and period.
 *
 * @param {{ entity: string, measure: string, period: string }} figure
 * @returns {string}
 */
export function figureKey({ entity, measure, period }) {
  return `${entity} ${measure} ${period}`;
}

/**
 * The key of an edge decision, its ends canonical: two entries with the same
 * key are one edge.
 *
 * @param {{ from: string, to: string, kind: string }} edge
 * @returns {string}
 */
export function edgeKey({ from, to, kind }) {
  const [a, b] = canonicalEnds(kind, from, to);
  return `${a} ${kind} ${b}`;
}

const SOURCES = "a list of sources";

/**
 * The fields each file's entries may carry, and how each is checked. A field
 * missing here is refused, so a typo is caught rather than ignored.
 */
const FIELDS = {
  fortunes: {
    entity: { required: true, check: isRef, expect: "a QID or a slug" },
    label: { required: true, check: isText, expect: "a text" },
    foreign: { check: isBoolean, expect: "true or false" },
    sources: { required: true, check: Array.isArray, expect: SOURCES },
  },
  entities: {
    ref: { required: true, check: isRef, expect: "a QID or a slug" },
    kind: { check: isText, expect: "a text" },
    label: { check: isText, expect: "a text" },
    description: { check: isText, expect: "a text" },
    category: { check: isCategoryOrNull, expect: "a category code or null" },
    inception: { check: isPartialDate, expect: "YYYY, YYYY-MM or YYYY-MM-DD" },
    exclude_images: {
      check: isImageKindList,
      expect: `a list of image kinds (${Object.keys(IMAGE_KINDS).join(", ")}), each once`,
    },
  },
  edges: {
    from: { required: true, check: isRef, expect: "a QID or a slug" },
    to: { required: true, check: isRef, expect: "a QID or a slug" },
    kind: { required: true, check: isEdgeKind, expect: "an edge kind" },
    status: {
      required: true,
      check: isDecision,
      expect: "confirmed or rejected",
    },
    controls: { check: isBoolean, expect: "true or false" },
    share_pct: { check: isShare, expect: "a number from 0 to 100" },
    start_on: { check: isPartialDateOrNull, expect: "a date or null" },
    end_on: { check: isPartialDateOrNull, expect: "a date or null" },
    price_amount: { check: isPrice, expect: "a whole number above 0" },
    price_currency: { check: isCurrency, expect: "a currency code" },
    sources: { check: Array.isArray, expect: SOURCES },
    checked_on: { check: isDay, expect: "YYYY-MM-DD" },
  },
  estimates: {
    fortune: { required: true, check: isRef, expect: "a QID or a slug" },
    ranking: { required: true, check: isText, expect: "a text" },
    year: { required: true, check: Number.isInteger, expect: "a year" },
    amount_eur: { check: Number.isInteger, expect: "a whole number" },
    amount_usd: { check: Number.isInteger, expect: "a whole number" },
    rank: { check: Number.isInteger, expect: "a whole number" },
    sources: { required: true, check: Array.isArray, expect: SOURCES },
  },
  figures: {
    entity: { required: true, check: isRef, expect: "a QID or a slug" },
    measure: {
      required: true,
      check: isMeasure,
      expect: `a measure (${Object.keys(MEASURES).join(", ")})`,
    },
    period: {
      required: true,
      check: isPartialDate,
      expect: "YYYY, YYYY-MM or YYYY-MM-DD",
    },
    status: {
      required: true,
      check: isDecision,
      expect: "confirmed or rejected",
    },
    amount: { check: isNumber, expect: "a number" },
    currency: { check: isCurrency, expect: "a currency code" },
    sources: { check: Array.isArray, expect: SOURCES },
    checked_on: { check: isDay, expect: "YYYY-MM-DD" },
  },
};

/**
 * The fields a source may carry, checked as an entry's are.
 */
const SOURCE_FIELDS = {
  url: {
    required: true,
    check: isSourceUrl,
    expect: "an http(s) URL other than Wikidata",
  },
  checked_on: { required: true, check: isDay, expect: "YYYY-MM-DD" },
  establishes: {
    required: true,
    check: isNameList,
    expect: "a list of what it establishes, each once",
  },
  title: { check: isText, expect: "a text" },
  published_on: { check: isPartialDate, expect: "YYYY, YYYY-MM or YYYY-MM-DD" },
};

/**
 * Every error in a curation, each prefixed with the file and entry it is in:
 * fields missing, unknown or malformed, duplicates, a fact without a source
 * that establishes it or a value no source establishes, an estimate for an
 * entity that is not a fortune, a slug entity without a kind and a label, a
 * price without its currency, a figure whose amount or currency does not
 * fit its measure. Empty when the curation can be imported.
 *
 * @param {Curation} curation
 * @returns {string[]}
 */
export function validateCuration(curation) {
  const errors = [];
  for (const [name, fields] of Object.entries(FIELDS)) {
    const file = CURATION_FILES[name];
    const list = curation[name];
    if (!Array.isArray(list)) {
      errors.push(`${file}: a list is expected`);
      continue;
    }
    list.forEach((entry, index) => {
      const at = `${file}[${index}]`;
      if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
        errors.push(`${at}: an object is expected`);
        return;
      }
      checkFields(entry, fields, at, errors);
      if (Array.isArray(entry.sources)) {
        entry.sources.forEach((source, i) => {
          const where = `${at}.sources[${i}]`;
          if (
            source === null ||
            typeof source !== "object" ||
            Array.isArray(source)
          ) {
            errors.push(`${where}: an object is expected`);
          } else {
            checkFields(source, SOURCE_FIELDS, where, errors);
          }
        });
      }
    });
  }
  if (errors.length > 0) return errors;

  duplicates(curation.fortunes, (f) => f.entity, "fortunes.json", errors);
  duplicates(curation.entities, (e) => e.ref, "entities.json", errors);
  duplicates(curation.edges, edgeKey, "edges.json", errors);
  duplicates(
    curation.estimates,
    (e) => `${e.fortune} ${e.ranking} ${e.year}`,
    "estimates.json",
    errors,
  );
  duplicates(curation.figures, figureKey, "figures.json", errors);

  curation.entities.forEach((entity, index) => {
    if (!isQid(entity.ref) && (entity.kind == null || entity.label == null)) {
      errors.push(
        `entities.json[${index}]: an entity without a QID needs a kind and a label`,
      );
    }
  });
  curation.edges.forEach((edge, index) => {
    const at = `edges.json[${index}]`;
    if (edge.from === edge.to) {
      errors.push(`${at}: an edge joins two entities`);
    }
    checkDecision(edge, "edge", at, errors);
    if ((edge.price_amount == null) !== (edge.price_currency == null)) {
      errors.push(`${at}: a price needs both price_amount and price_currency`);
    }
    if (edge.price_amount != null && edge.kind !== "owns") {
      errors.push(`${at}.price_amount: only an ownership has a price`);
    }
  });
  curation.figures.forEach((figure, index) => {
    const at = `figures.json[${index}]`;
    checkDecision(figure, "figure", at, errors);
    if (figure.status !== "confirmed") {
      if (figure.amount != null || figure.currency != null) {
        errors.push(`${at}: a rejected figure states no amount`);
      }
      return;
    }
    if (figure.amount == null) {
      errors.push(`${at}.amount: a confirmed figure states its amount`);
    } else if (!fitsMeasure(figure.measure, figure.amount)) {
      errors.push(
        `${at}.amount: ${figure.amount} does not fit ${figure.measure} (${MEASURES[figure.measure].unit})`,
      );
    }
    if (hasCurrency(figure.measure) && figure.currency == null) {
      errors.push(`${at}.currency: ${figure.measure} is an amount of money`);
    }
    if (!hasCurrency(figure.measure) && figure.currency != null) {
      errors.push(`${at}.currency: ${figure.measure} has no currency`);
    }
  });
  for (const name of /** @type {const} */ ([
    "fortunes",
    "edges",
    "estimates",
    "figures",
  ])) {
    curation[name].forEach((entry, index) => {
      if (entry.sources != null) {
        checkEstablished(
          entry,
          ESTABLISHABLE[name],
          `${CURATION_FILES[name]}[${index}]`,
          errors,
        );
      }
    });
  }
  const fortunes = new Set(curation.fortunes.map((f) => f.entity));
  curation.estimates.forEach((estimate, index) => {
    if (!fortunes.has(estimate.fortune)) {
      errors.push(
        `estimates.json[${index}].fortune: ${estimate.fortune} is not in fortunes.json`,
      );
    }
  });
  return errors;
}

/**
 * Records an error unless a decision is complete for its status: a
 * confirmation with sources, each dated, and no date of its own; a
 * rejection with its date and no source.
 *
 * @param {{ status: string, sources?: unknown, checked_on?: unknown }} entry
 * @param {"edge" | "figure"} noun
 * @param {string} at
 * @param {string[]} errors
 */
function checkDecision(entry, noun, at, errors) {
  if (entry.status === "confirmed") {
    if (entry.sources == null) {
      errors.push(`${at}: a confirmed ${noun} needs sources`);
    }
    if (entry.checked_on != null) {
      errors.push(
        `${at}.checked_on: a confirmed ${noun} dates each source instead`,
      );
    }
  } else {
    if (entry.checked_on == null) {
      errors.push(`${at}: a rejected ${noun} needs a checked_on`);
    }
    if (entry.sources != null) {
      errors.push(`${at}.sources: a rejected ${noun} needs no source`);
    }
  }
}

/**
 * Records an error for each field of an object unknown, missing or malformed.
 *
 * @param {Record<string, unknown>} object
 * @param {Record<string, { required?: boolean, check: (value: unknown) => boolean, expect: string }>} fields
 * @param {string} at
 * @param {string[]} errors
 */
function checkFields(object, fields, at, errors) {
  for (const key of Object.keys(object)) {
    if (!Object.hasOwn(fields, key)) errors.push(`${at}.${key}: unknown`);
  }
  for (const [key, { required, check, expect }] of Object.entries(fields)) {
    if (!Object.hasOwn(object, key)) {
      if (required) errors.push(`${at}.${key}: missing`);
    } else if (!check(object[key])) {
      errors.push(`${at}.${key}: ${expect} is expected`);
    }
  }
}

/**
 * Records an error unless the sources of an entry establish exactly what it
 * asserts: the fact and each value it states, every one by some source, and
 * nothing it does not state.
 *
 * @param {Record<string, any>} entry
 * @param {ReadonlyArray<string>} establishable
 * @param {string} at
 * @param {string[]} errors
 */
function checkEstablished(entry, establishable, at, errors) {
  const asserted = assertedFields(entry, establishable);
  if (entry.sources.length === 0) {
    errors.push(`${at}.sources: at least one source is expected`);
    return;
  }
  entry.sources.forEach((source, i) => {
    for (const name of source.establishes) {
      if (!asserted.includes(name)) {
        errors.push(
          establishable.includes(name)
            ? `${at}.sources[${i}].establishes: ${name} is not stated by the entry`
            : `${at}.sources[${i}].establishes: ${name} is not one of ${establishable.join(", ")}`,
        );
      }
    }
  });
  for (const name of asserted) {
    if (!entry.sources.some((source) => source.establishes.includes(name))) {
      errors.push(
        name === FACT
          ? `${at}.sources: none establishes the fact`
          : `${at}.${name}: no source establishes it`,
      );
    }
  }
}

/**
 * Records an error for each entry whose key an earlier entry already has.
 *
 * @param {any[]} list
 * @param {(entry: any) => string} keyOf
 * @param {string} file
 * @param {string[]} errors
 */
function duplicates(list, keyOf, file, errors) {
  const seen = new Map();
  list.forEach((entry, index) => {
    const key = keyOf(entry);
    if (seen.has(key)) {
      errors.push(`${file}[${index}]: same as entry ${seen.get(key)}`);
    } else {
      seen.set(key, index);
    }
  });
}

/** @param {unknown} value */
function isRef(value) {
  return typeof value === "string" && (isQid(value) || SLUG.test(value));
}

/** @param {unknown} value */
function isText(value) {
  return typeof value === "string" && value.trim() !== "";
}

/** @param {unknown} value */
function isNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

/** @param {unknown} value */
function isPrice(value) {
  return Number.isInteger(value) && value > 0;
}

/** @param {unknown} value */
function isBoolean(value) {
  return typeof value === "boolean";
}

/** @param {unknown} value */
function isCategoryOrNull(value) {
  return value === null || isCategory(value);
}

/** @param {unknown} value */
function isImageKindList(value) {
  return (
    Array.isArray(value) &&
    value.every(isImageKind) &&
    new Set(value).size === value.length
  );
}

/** @param {unknown} value */
function isNameList(value) {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(isText) &&
    new Set(value).size === value.length
  );
}

/** @param {unknown} value */
function isDecision(value) {
  return value === "confirmed" || value === "rejected";
}

/** @param {unknown} value */
function isShare(value) {
  return typeof value === "number" && value >= 0 && value <= 100;
}

/** @param {unknown} value */
function isPartialDate(value) {
  return typeof value === "string" && PARTIAL_DATE.test(value);
}

/** @param {unknown} value */
function isPartialDateOrNull(value) {
  return value === null || isPartialDate(value);
}
