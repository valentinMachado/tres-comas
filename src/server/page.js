/**
 * The page as the server sends it (docs/API.md § The page): `index.html`
 * with its title and preview tags (Open Graph) saying the node a URL names,
 * read from the database, so a shared link reads « Qui possède Le Monde ? »
 * without the page's script having run. The image is the site's own, the
 * same for every node (`og:image` in `index.html`).
 */

/**
 * Escapes a text for an HTML attribute or element.
 *
 * @param {string} text
 * @returns {string}
 */
function escapeHtml(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * The page with a preview's words, and the absolute URLs a preview needs
 * (`og:url`, `og:image`: a relative one is not read by the sites that show
 * previews).
 *
 * @param {string} html `index.html`, every tag below in it.
 * @param {{ heading: string, title: string, description: string }} preview
 *   As `previewOf` words it.
 * @param {{ origin: string, path: string }} at Where the page is asked
 *   from: `https://host`, and its path.
 * @returns {string}
 * @throws {Error} When `index.html` lacks one of the tags, so the tests
 *   catch a page edited without its preview.
 */
export function pageOf(html, preview, { origin, path }) {
  const absolute = (url) => (url.startsWith("/") ? origin + url : url);
  const metas = [
    ["name", "description", () => preview.description],
    ["property", "og:title", () => preview.heading],
    ["property", "og:description", () => preview.description],
    ["property", "og:url", () => origin + path],
    ["property", "og:image", (current) => absolute(current)],
  ];
  let page = replaceOnce(
    html,
    /<title>[^<]*<\/title>/,
    () => `<title>${escapeHtml(preview.title)}</title>`,
  );
  for (const [attribute, name, valueOf] of metas) {
    page = replaceOnce(
      page,
      new RegExp(`(<meta\\s+${attribute}="${name}"\\s+content=")([^"]*)(")`),
      (_, before, current, after) =>
        before + escapeHtml(valueOf(current)) + after,
    );
  }
  return page;
}

/**
 * Replaces the one match of a pattern, or throws when there is none.
 *
 * @param {string} text
 * @param {RegExp} pattern
 * @param {(...groups: string[]) => string} replacer
 */
function replaceOnce(text, pattern, replacer) {
  if (!pattern.test(text)) throw new Error(`index.html lacks ${pattern}`);
  return text.replace(pattern, replacer);
}

/**
 * Where a request was made from, as the visitor typed it: behind nginx,
 * the scheme it forwards (`X-Forwarded-Proto`), and the host asked.
 *
 * @param {import("node:http").IncomingMessage} req
 * @returns {string} `https://host`.
 */
export function originOf(req) {
  const forwarded = req.headers["x-forwarded-proto"];
  const scheme = String(forwarded ?? "http")
    .split(",")[0]
    .trim();
  return `${scheme === "https" ? "https" : "http"}://${req.headers.host ?? "localhost"}`;
}
