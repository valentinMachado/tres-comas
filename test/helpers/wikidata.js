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
 */
export function entity(id, label, claims = {}) {
  return {
    id,
    labels: { fr: { language: "fr", value: label } },
    descriptions: {},
    claims,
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
