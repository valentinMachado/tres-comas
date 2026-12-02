/**
 * The crawl's only door to the network (CLAUDE.md rule 5): every request to
 * Wikidata, Commons and Commons' thumbnails goes through `createHttp`. `fetch`
 * and `sleep` are given, so the tests run it on a simulated network.
 */

/** A read that asks for the request to be tried again (a lagged server). */
const RETRY = Symbol("retry");

/**
 * @typedef {object} Http
 * @property {(url: URL) => Promise<any>} json A MediaWiki-style JSON body:
 *   retried while it reports `maxlag`, refused when it reports another error.
 * @property {(url: URL, maxBytes: number) => Promise<Uint8Array>} bytes A
 *   file's bytes, refused past `maxBytes`.
 */

/**
 * An HTTP client, polite by construction: one request at a time with a pause
 * before each, and a retry with back-off on a network error, an HTTP 429 or
 * 5xx, or a lagged server, honouring `Retry-After`. A client error (4xx) is
 * not retried.
 *
 * @param {object} options
 * @param {string} options.userAgent Wikimedia asks for one naming the tool
 *   and a contact.
 * @param {typeof globalThis.fetch} [options.fetch]
 * @param {(ms: number) => Promise<void>} [options.sleep]
 * @param {number} [options.pauseMs] The pause before every request.
 * @param {number} [options.retries] Retries after a first failed attempt.
 * @returns {Http}
 */
export function createHttp({
  userAgent,
  fetch = globalThis.fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  pauseMs = 500,
  retries = 4,
}) {
  /**
   * @template T
   * @param {URL} url
   * @param {string} accept
   * @param {(response: Response) => Promise<T | typeof RETRY>} read
   * @returns {Promise<T>}
   */
  async function get(url, accept, read) {
    for (let attempt = 0; ; attempt++) {
      await sleep(pauseMs);
      const last = attempt === retries;
      const backoff = 2000 * 2 ** attempt;
      let response;
      try {
        response = await fetch(url, {
          headers: { "User-Agent": userAgent, Accept: accept },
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
      const result = await read(response);
      if (result !== RETRY) return result;
      if (last)
        throw new Error(`${url}: still lagged after ${retries} retries`);
      await sleep(retryAfterMs(response) ?? backoff);
    }
  }

  return {
    json(url) {
      return get(url, "application/json", async (response) => {
        const body = await response.json();
        if (body.error?.code === "maxlag") return RETRY;
        if (body.error) {
          throw new Error(`${url}: ${body.error.code}: ${body.error.info}`);
        }
        return body;
      });
    },

    bytes(url, maxBytes) {
      return get(url, "*/*", async (response) => {
        const declared = Number(response.headers?.get?.("content-length"));
        if (declared > maxBytes) {
          throw new Error(`${url}: ${declared} bytes, over ${maxBytes}`);
        }
        const body = new Uint8Array(await response.arrayBuffer());
        if (body.byteLength > maxBytes) {
          throw new Error(`${url}: ${body.byteLength} bytes, over ${maxBytes}`);
        }
        return body;
      });
    },
  };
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
