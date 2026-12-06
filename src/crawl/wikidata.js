/**
 * Wikidata's API and its SPARQL endpoint, reached through the crawl's HTTP
 * client (`http.js`).
 */

const API = "https://www.wikidata.org/w/api.php";
const SPARQL = "https://query.wikidata.org/sparql";

/** The most ids `wbgetentities` accepts in one request. */
export const ENTITIES_PER_REQUEST = 50;

/**
 * @typedef {object} Wikidata
 * @property {(qids: string[]) => Promise<Map<string, any>>} entities The
 *   entities asked for, keyed by the QID asked (a redirect yields the entity
 *   it leads to; a missing entity is left out), with their labels,
 *   descriptions, statements and French Wikipedia sitelink.
 * @property {(owners: string[]) => Promise<{ item: string, owner: string }[]>} ownedBy
 *   The items a current, non-deprecated P127 (owned by) or P749 (parent
 *   organization) statement says each owner holds.
 */

/**
 * A Wikidata client over the crawl's polite HTTP client, which it shares with
 * Commons so that one pause spaces every request of the crawl.
 *
 * @param {{ http: import("./http.js").Http }} options
 * @returns {Wikidata}
 */
export function createWikidata({ http }) {
  return {
    async entities(qids) {
      if (qids.length > ENTITIES_PER_REQUEST) {
        throw new Error(`at most ${ENTITIES_PER_REQUEST} entities at a time`);
      }
      const result = new Map();
      if (qids.length === 0) return result;
      const url = new URL(API);
      url.search = new URLSearchParams({
        action: "wbgetentities",
        ids: qids.join("|"),
        props: "labels|descriptions|claims|sitelinks",
        languages: "fr|mul|en",
        sitefilter: "frwiki",
        format: "json",
        formatversion: "2",
        maxlag: "5",
      }).toString();
      const body = await http.json(url);
      for (const [asked, entity] of Object.entries(body.entities ?? {})) {
        if (entity && !("missing" in entity)) result.set(asked, entity);
      }
      return result;
    },

    async ownedBy(owners) {
      if (owners.length === 0) return [];
      const values = owners.map((qid) => `wd:${qid}`).join(" ");
      const query = `SELECT ?item ?owner WHERE {
  VALUES ?owner { ${values} }
  { ?item p:P127 ?st . ?st ps:P127 ?owner . }
  UNION { ?item p:P749 ?st . ?st ps:P749 ?owner . }
  ?st wikibase:rank ?rank .
  FILTER (?rank != wikibase:DeprecatedRank)
  FILTER NOT EXISTS { ?st pq:P582 ?end . }
}`;
      const url = new URL(SPARQL);
      url.search = new URLSearchParams({ query, format: "json" }).toString();
      const body = await http.json(url);
      const pairs = [];
      for (const row of body.results?.bindings ?? []) {
        const item = qidOf(row.item?.value);
        const owner = qidOf(row.owner?.value);
        if (item && owner) pairs.push({ item, owner });
      }
      return pairs;
    },
  };
}

/**
 * The QID at the end of an entity URI.
 *
 * @param {string | undefined} uri
 * @returns {string | null}
 */
function qidOf(uri) {
  const match = /\/entity\/(Q\d+)$/.exec(uri ?? "");
  return match ? match[1] : null;
}
