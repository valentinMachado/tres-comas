/**
 * Wikimedia Commons, reached through the crawl's HTTP client (`http.js`):
 * what a file's licence and author are, and its thumbnail's bytes.
 */

const API = "https://commons.wikimedia.org/w/api.php";

/**
 * The hosts thumbnails are downloaded from; any other is refused. Commons
 * answered with `upload.wikimedia.org`, and now with `thumb.wikimedia.org`.
 */
const UPLOADS = new Set(["upload.wikimedia.org", "thumb.wikimedia.org"]);

/** The most titles the API accepts in one query. */
export const FILES_PER_REQUEST = 50;

/** The width thumbnails are asked at, in pixels: the size the page shows. */
export const THUMB_WIDTH = 400;

/** The largest thumbnail accepted, in bytes. */
export const MAX_THUMB_BYTES = 5 * 1024 * 1024;

/**
 * @typedef {object} ImageInfo What Commons says of a file.
 * @property {string} commons_url The file's page on Commons, where its
 *   licence and history are.
 * @property {string} thumb_url The thumbnail, `THUMB_WIDTH` pixels wide at
 *   most (an SVG is rendered to PNG).
 * @property {string | null} uploaded_at When the file's current version was
 *   uploaded: a new upload keeps the file's name.
 * @property {string | null} license The licence's short name (`CC BY-SA
 *   4.0`, `Public domain`), null when Commons gives none.
 * @property {string | null} author The author, as plain text.
 */

/**
 * @typedef {object} Commons
 * @property {(files: string[]) => Promise<Map<string, ImageInfo>>} imageInfo
 *   The files asked for (names without `File:`, as Wikidata gives them),
 *   keyed by the name asked; a missing file is left out.
 * @property {(url: string) => Promise<Uint8Array>} thumbnail A thumbnail's
 *   bytes, from Commons' upload hosts only.
 */

/**
 * A Commons client over the crawl's HTTP client, which it shares with
 * Wikidata so that one pause spaces every request of the crawl.
 *
 * @param {{ http: import("./http.js").Http }} options
 * @returns {Commons}
 */
export function createCommons({ http }) {
  return {
    async imageInfo(files) {
      if (files.length > FILES_PER_REQUEST) {
        throw new Error(`at most ${FILES_PER_REQUEST} files at a time`);
      }
      const result = new Map();
      if (files.length === 0) return result;
      const url = new URL(API);
      url.search = new URLSearchParams({
        action: "query",
        prop: "imageinfo",
        titles: files.map((file) => `File:${file}`).join("|"),
        redirects: "1",
        iiprop: "url|timestamp|extmetadata",
        iiurlwidth: String(THUMB_WIDTH),
        iiextmetadatafilter: "LicenseShortName|Artist",
        iiextmetadatalanguage: "fr",
        format: "json",
        formatversion: "2",
        maxlag: "5",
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
      for (const file of files) {
        let title = `File:${file}`;
        for (let hops = 0; renamed.has(title) && hops < 3; hops++) {
          title = renamed.get(title);
        }
        const info = pages.get(title)?.imageinfo?.[0];
        if (!info?.thumburl || !info.descriptionurl) continue;
        const metadata = info.extmetadata ?? {};
        result.set(file, {
          commons_url: info.descriptionurl,
          thumb_url: info.thumburl,
          uploaded_at: info.timestamp ?? null,
          license: plainText(metadata.LicenseShortName?.value) || null,
          author: plainText(metadata.Artist?.value) || null,
        });
      }
      return result;
    },

    async thumbnail(url) {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" || !UPLOADS.has(parsed.hostname)) {
        throw new Error(`${url}: not a Commons upload`);
      }
      return http.bytes(parsed, MAX_THUMB_BYTES);
    },
  };
}

const ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/**
 * An HTML fragment as Commons' metadata gives it (`<a href="…">Jean
 * Dupont</a>`), as plain text: tags removed, entities decoded, white space
 * collapsed.
 *
 * @param {unknown} html
 * @returns {string}
 */
export function plainText(html) {
  if (typeof html !== "string") return "";
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, name) => {
      if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? entity;
      const code =
        name[1].toLowerCase() === "x"
          ? parseInt(name.slice(2), 16)
          : Number(name.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/\s+/g, " ")
    .trim();
}
