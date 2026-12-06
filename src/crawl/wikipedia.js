/**
 * The French Wikipedia, reached through the crawl's HTTP client (`http.js`):
 * the main image of an article, when it is free and on Commons, for an
 * entity Wikidata gives no image of (the `article` kind of
 * `src/shared/image-kinds.js`).
 */

const API = "https://fr.wikipedia.org/w/api.php";

/** The most titles the API accepts in one query. */
export const TITLES_PER_REQUEST = 50;

/**
 * @typedef {object} Wikipedia
 * @property {(titles: string[]) => Promise<Map<string, string>>} pageImages
 *   The main image of each article asked, keyed by the title asked: a
 *   Commons file name without `File:`, as Wikidata gives one. An article
 *   without one, whose image is not free (a brand's logo uploaded to the
 *   French Wikipedia under fair use) or is not on Commons, is left out.
 */

/**
 * A Wikipedia client over the crawl's HTTP client, which it shares with
 * Wikidata and Commons so that one pause spaces every request of the crawl.
 *
 * @param {{ http: import("./http.js").Http }} options
 * @returns {Wikipedia}
 */
export function createWikipedia({ http }) {
  /**
   * A query of the API, with what it renamed (normalized, redirected) and
   * its pages by title.
   *
   * @param {Record<string, string>} params
   */
  async function query(params) {
    const url = new URL(API);
    url.search = new URLSearchParams({
      action: "query",
      redirects: "1",
      format: "json",
      formatversion: "2",
      maxlag: "5",
      ...params,
    }).toString();
    const { query = {} } = await http.json(url);
    const renamed = new Map(
      [...(query.normalized ?? []), ...(query.redirects ?? [])].map(
        ({ from, to }) => [from, to],
      ),
    );
    const pages = new Map(
      (query.pages ?? []).map((page) => [page.title, page]),
    );
    /** The page a title asked leads to. */
    const pageOf = (title) => {
      for (let hops = 0; renamed.has(title) && hops < 3; hops++) {
        title = renamed.get(title);
      }
      return pages.get(title);
    };
    return pageOf;
  }

  return {
    async pageImages(titles) {
      if (titles.length > TITLES_PER_REQUEST) {
        throw new Error(`at most ${TITLES_PER_REQUEST} titles at a time`);
      }
      const result = new Map();
      if (titles.length === 0) return result;
      const articles = await query({
        prop: "pageimages",
        piprop: "name",
        pilicense: "free",
        pilimit: String(TITLES_PER_REQUEST),
        titles: titles.join("|"),
      });
      /** @type {Map<string, string>} */
      const images = new Map();
      for (const title of titles) {
        const name = articles(title)?.pageimage;
        if (typeof name === "string" && name !== "") {
          images.set(title, name.replaceAll("_", " "));
        }
      }
      const files = [...new Set(images.values())];
      if (files.length === 0) return result;
      // A free file may still be the French Wikipedia's own, not Commons'.
      const repositories = await query({
        prop: "imageinfo",
        iiprop: "size",
        titles: files.map((file) => `File:${file}`).join("|"),
      });
      for (const [title, file] of images) {
        if (repositories(`File:${file}`)?.imagerepository === "shared") {
          result.set(title, file);
        }
      }
      return result;
    },
  };
}
