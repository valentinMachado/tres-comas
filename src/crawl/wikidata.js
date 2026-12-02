/**
 * The crawl's only door to the network (CLAUDE.md rule 5): Wikidata's API and
 * its SPARQL endpoint. `fetch` and `sleep` are given, so the tests run it on a
 * simulated network.
 */

const API = "https://www.wikidata.org/w/api.php";
const SPARQL = "https://query.wikidata.org/sparql";

/** The most ids `wbgetentities` accepts in one request. */
export const ENTITIES_PER_REQUEST = 50;

/**
 * @typedef {object} Wikidata
 * @property {(qids: string[]) => Promise<Map<string, any>>} entities The
 *   entities asked for, keyed by the QID asked (a redirect yields the entity
 *   it leads to; a missing entity is left out).
 * @property {(owners: string[]) => Promise<{ item: string, owner: string }[]>} ownedBy
 *   The items a current, non-deprecated P127 (owned by) or P749 (parent
 *   organization) statement says each owner holds.
 */

/**
 * A Wikidata client, polite by construction: one request at a time with a
 * pause between them, `maxlag` on the API, and a retry with back-off on a
 * network error, an HTTP 429 or 5xx, or a lagged server, honouring
 * `Retry-After`.
 *
 * @param {object} options
 * @param {string} options.userAgent Wikimedia asks for one naming the tool
 *   and a contact.
 * @param {typeof globalThis.fetch} [options.fetch]
 * @param {(ms: number) => Promise<void>} [options.sleep]
 * @param {number} [options.pauseMs] The pause before every request.
 * @param {number} [options.retries] Retries after a first failed attempt.
 * @returns {Wikidata}
 */
export function createWikidata({
  userAgent,
  fetch = globalThis.fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  pauseMs = 500,
  retries = 4,
}) {
  /**
   * @param {URL} url
   * @returns {Promise<any>}
   */
  async function getJson(url) {
    for (let attempt = 0; ; attempt++) {
      await sleep(pauseMs);
      const last = attempt === retries;
      const backoff = 2000 * 2 ** attempt;
      let response;
      try {
        response = await fetch(url, {
          headers: { "User-Agent": userAgent, Accept: "application/json" },
        });
      } catch (error) {
        if (last) throw error;
        await sleep(backoff);
        continue;
      }
      if (response.status === 429 || response.status >= 500) {
        if (last) throw new Error(`${url}: HTTP ${response.status}`);
        await sleep(retryAfterMs(response) ?? backoff);
        continue;
      }
      if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
      const body = await response.json();
      if (body.error?.code === "maxlag" && !last) {
        await sleep(retryAfterMs(response) ?? backoff);
        continue;
      }
      if (body.error) {
        throw new Error(`${url}: ${body.error.code}: ${body.error.info}`);
      }
      return body;
    }
  }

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
        props: "labels|descriptions|claims",
        languages: "fr|en",
        format: "json",
        formatversion: "2",
        maxlag: "5",
      }).toString();
      const body = await getJson(url);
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
      const body = await getJson(url);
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

/**
 * The delay a `Retry-After` header asks for, in seconds only.
 *
 * @param {Response} response
 * @returns {number | null}
 */
function retryAfterMs(response) {
  const seconds = Number(response.headers?.get?.("retry-after"));
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
}
