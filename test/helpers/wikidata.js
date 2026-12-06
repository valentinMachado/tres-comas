/**
 * Fake Wikidata, for the crawl's tests: entities in `wbgetentities` shape and
 * a client serving them from memory, never the network.
 */

/**
 * A statement whose value is an item.
 *
 * @param {string} value The QID it points to.
 * @param {{ id?: string, rank?: string, start?: string, end?: string,
 *   share?: number }} [options] Dates as `+YYYY-MM-DDT00:00:00Z` at day
 *   precision; share as a fraction.
 */
export function statement(value, options = {}) {
  const qualifiers = {};
  if (options.start) qualifiers.P580 = [timeSnak(options.start)];
  if (options.end) qualifiers.P582 = [timeSnak(options.end)];
  if (options.share != null) {
    qualifiers.P1107 = [
      {
        snaktype: "value",
        datavalue: { value: { amount: `+${options.share}`, unit: "1" } },
      },
    ];
  }
  return {
    id: options.id ?? `${value}$stmt`,
    rank: options.rank ?? "normal",
    mainsnak: {
      snaktype: "value",
      datavalue: { type: "wikibase-entityid", value: { id: value } },
    },
    qualifiers,
  };
}

/**
 * A statement whose value is a quantity, as Wikidata states a revenue or a
 * staff count.
 *
 * @param {number} amount
 * @param {{ unit?: string, at?: string, precision?: number, rank?: string,
 *   id?: string, reference?: string }} [options] `unit`: a QID, or "1" for a
 *   plain number; `at`: the point in time (P585), `YYYY-MM-DD`;
 *   `reference`: a reference URL (P854).
 */
export function quantityStatement(amount, options = {}) {
  const unit = options.unit ?? "Q4916";
  const qualifiers = {};
  if (options.at) {
    qualifiers.P585 = [timeSnak(options.at, options.precision ?? 9)];
  }
  return {
    id: options.id ?? `stmt-${amount}-${options.at}`,
    rank: options.rank ?? "normal",
    mainsnak: {
      snaktype: "value",
      datavalue: {
        type: "quantity",
        value: {
          amount: `${amount < 0 ? "" : "+"}${amount}`,
          unit: unit === "1" ? "1" : `http://www.wikidata.org/entity/${unit}`,
        },
      },
    },
    qualifiers,
    references: options.reference
      ? [
          {
            snaks: {
              P854: [
                { snaktype: "value", datavalue: { value: options.reference } },
              ],
            },
          },
        ]
      : [],
  };
}

/**
 * A time snak at day precision.
 *
 * @param {string} day `YYYY-MM-DD`
 */
export function timeSnak(day, precision = 11) {
  return {
    snaktype: "value",
    datavalue: { value: { time: `+${day}T00:00:00Z`, precision } },
  };
}

/**
 * An entity with a French label and the given statements.
 *
 * @param {string} id
 * @param {string} label
 * @param {Record<string, any[]>} [claims]
 * @param {{ article?: string }} [options] The title of its French
 *   Wikipedia article.
 */
export function entity(id, label, claims = {}, { article } = {}) {
  return {
    id,
    labels: { fr: { language: "fr", value: label } },
    descriptions: {},
    claims,
    sitelinks: article ? { frwiki: { site: "frwiki", title: article } } : {},
  };
}

/**
 * A client over a list of entities, answering `ownedBy` from their P127 and
 * P749 statements without an end, and counting the QIDs it was asked for.
 *
 * @param {any[]} entities
 */
export function fakeWikidata(entities) {
  const byId = new Map(entities.map((e) => [e.id, e]));
  const asked = [];
  return {
    asked,
    failAfter: Infinity,
    async entities(qids) {
      if (asked.length >= this.failAfter) throw new Error("network down");
      asked.push(...qids);
      return new Map(
        qids.filter((qid) => byId.has(qid)).map((qid) => [qid, byId.get(qid)]),
      );
    },
    async ownedBy(owners) {
      const pairs = [];
      for (const e of entities) {
        for (const property of ["P127", "P749"]) {
          for (const s of e.claims[property] ?? []) {
            const owner = s.mainsnak.datavalue.value.id;
            if (owners.includes(owner) && !s.qualifiers?.P582) {
              pairs.push({ item: e.id, owner });
            }
          }
        }
      }
      return pairs;
    },
  };
}

/**
 * A statement whose value is a Commons file name, as P154 and P18 hold.
 *
 * @param {string} file
 * @param {{ rank?: string }} [options]
 */
export function fileStatement(file, options = {}) {
  return {
    id: `${file}$stmt`,
    rank: options.rank ?? "normal",
    mainsnak: {
      snaktype: "value",
      datavalue: { type: "string", value: file },
    },
  };
}

/**
 * A Commons client over a table of files, keyed by name: each with its
 * licence, author and upload time. A thumbnail's bytes are its name's; it
 * counts the thumbnails downloaded, and fails those named in `failing`.
 *
 * @param {Record<string, { license?: string | null, author?: string | null,
 *   uploaded_at?: string }>} files
 */
export function fakeCommons(files) {
  const downloads = [];
  const failing = new Set();
  const thumbOf = (file) =>
    `https://upload.wikimedia.org/thumb/${encodeURIComponent(file)}/400px-${encodeURIComponent(file)}${file.endsWith(".svg") ? ".png" : ""}`;
  return {
    downloads,
    failing,
    async imageInfo(names) {
      const result = new Map();
      for (const name of names) {
        const file = files[name];
        if (!file) continue;
        result.set(name, {
          commons_url: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(name)}`,
          thumb_url: thumbOf(name),
          uploaded_at: file.uploaded_at ?? "2020-01-01T00:00:00Z",
          license: file.license ?? null,
          author: file.author ?? null,
        });
      }
      return result;
    },
    async thumbnail(url) {
      const name = Object.keys(files).find((file) => thumbOf(file) === url);
      if (failing.has(name)) throw new Error("HTTP 404");
      downloads.push(name);
      return new TextEncoder().encode(`bytes of ${name}`);
    },
  };
}

/**
 * A Wikipedia client over a table of articles' main images, by title: only
 * those on Commons, as the real client keeps; it records the titles asked.
 *
 * @param {Record<string, string>} images
 */
export function fakeWikipedia(images = {}) {
  const asked = [];
  return {
    asked,
    async pageImages(titles) {
      asked.push(...titles);
      return new Map(
        titles
          .filter((t) => Object.hasOwn(images, t))
          .map((t) => [t, images[t]]),
      );
    },
  };
}
