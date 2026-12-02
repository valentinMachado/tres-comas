import { readFile } from "node:fs/promises";
import path from "node:path";
import { SERVABLE_IMAGE_SQL } from "../db/showable.js";

/** Content types of the files `public/` serves, by extension. */
const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

/** The path images are served under: `/images/<image.file>`. */
const IMAGES_PATH = "/images/";

/**
 * Builds the server's request handler, without listening, so the tests drive
 * it on a port of their own. It reads only the disk: no request ever reaches
 * the network (CLAUDE.md rule 5).
 *
 * @param {object} options
 * @param {string} options.publicDir The folder served at `/`.
 * @param {import("node:sqlite").DatabaseSync | null} [options.db] The
 *   database, opened read-only; without one, no image is served.
 * @param {string} [options.imagesDir] The database's thumbnails
 *   (`imagesDirOf`), served under `/images/` when their row may be served.
 * @returns {(req: import("node:http").IncomingMessage,
 *   res: import("node:http").ServerResponse) => Promise<void>}
 */
export function createApp({ publicDir, db = null, imagesDir }) {
  const root = path.resolve(publicDir);
  const servable = db?.prepare(
    `SELECT file FROM image WHERE file = ? AND ${SERVABLE_IMAGE_SQL}`,
  );

  return async function handle(req, res) {
    const { pathname } = new URL(req.url ?? "/", "http://localhost");

    if (req.method !== "GET" && req.method !== "HEAD") {
      return send(res, 405, { error: "method-not-allowed" });
    }
    if (pathname === "/api/health") {
      return send(res, 200, { ok: true });
    }
    if (pathname.startsWith("/api/")) {
      return send(res, 404, { error: "not-found" });
    }
    if (pathname.startsWith(IMAGES_PATH)) {
      const name = pathname.slice(IMAGES_PATH.length);
      // A file is served only when a row names it and gives its licence.
      if (!servable || !imagesDir || !servable.get(name)) {
        return send(res, 404, { error: "not-found" });
      }
      return serveFile(req, res, path.join(imagesDir, name), {
        "cache-control": "public, max-age=31536000, immutable",
      });
    }

    const file = path.resolve(
      root,
      "." + (pathname.endsWith("/") ? pathname + "index.html" : pathname),
    );
    // A path walking out of public/ (`/../package.json`) is refused, not served.
    if (file !== root && !file.startsWith(root + path.sep)) {
      return send(res, 404, { error: "not-found" });
    }
    return serveFile(req, res, file);
  };
}

/**
 * Answers with a file from the disk, or a 404 when it cannot be read.
 *
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 * @param {string} file
 * @param {Record<string, string>} [headers]
 */
async function serveFile(req, res, file, headers = {}) {
  let body;
  try {
    body = await readFile(file);
  } catch {
    return send(res, 404, { error: "not-found" });
  }
  const type =
    CONTENT_TYPES[path.extname(file).toLowerCase()] ??
    "application/octet-stream";
  res.writeHead(200, { "content-type": type, ...headers });
  res.end(req.method === "HEAD" ? undefined : body);
}

/**
 * Answers with a JSON body.
 *
 * @param {import("node:http").ServerResponse} res
 * @param {number} status
 * @param {unknown} body
 */
function send(res, status, body) {
  res.writeHead(status, { "content-type": CONTENT_TYPES[".json"] });
  res.end(JSON.stringify(body));
}
