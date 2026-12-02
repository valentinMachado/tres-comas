import { readFile } from "node:fs/promises";
import path from "node:path";

/** Content types of the files `public/` serves, by extension. */
const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

/**
 * Builds the server's request handler, without listening, so the tests drive
 * it on a port of their own. It reads only the disk: no request ever reaches
 * the network (CLAUDE.md rule 5).
 *
 * @param {{ publicDir: string }} options `publicDir`: the folder served at `/`.
 * @returns {(req: import("node:http").IncomingMessage,
 *   res: import("node:http").ServerResponse) => Promise<void>}
 */
export function createApp({ publicDir }) {
  const root = path.resolve(publicDir);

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

    const file = path.resolve(
      root,
      "." + (pathname.endsWith("/") ? pathname + "index.html" : pathname),
    );
    // A path walking out of public/ (`/../package.json`) is refused, not served.
    if (file !== root && !file.startsWith(root + path.sep)) {
      return send(res, 404, { error: "not-found" });
    }
    try {
      const body = await readFile(file);
      const type =
        CONTENT_TYPES[path.extname(file).toLowerCase()] ??
        "application/octet-stream";
      res.writeHead(200, { "content-type": type });
      res.end(req.method === "HEAD" ? undefined : body);
    } catch {
      send(res, 404, { error: "not-found" });
    }
  };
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
