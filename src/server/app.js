import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SERVABLE_IMAGE_SQL } from "../db/showable.js";
import { isPossessionCategory } from "../shared/categories.js";
import { previewOf, refOfPath } from "../shared/find.js";
import { isClue, isGuess } from "../shared/questions.js";
import { createMap } from "./map.js";
import { originOf, pageOf } from "./page.js";
import { createQuiz } from "./quiz.js";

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
 * The path `src/shared/` is served under, so the page imports the same pure
 * modules as the server (CLAUDE.md rule 6) without a build step.
 */
const SHARED_PATH = "/shared/";
const SHARED_DIR = fileURLToPath(new URL("../shared/", import.meta.url));

/** How many questions a game asks unless told, and the most it may ask. */
const GAME_LENGTH = Object.freeze({ default: 10, max: 50 });

/** The most values a list in a query string is read for. */
const MAX_LIST = 200;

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
 * @param {() => number} [options.random] As `Math.random`, for the draw of
 *   questions; the tests give their own.
 * @returns {(req: import("node:http").IncomingMessage,
 *   res: import("node:http").ServerResponse) => Promise<void>}
 */
export function createApp({ publicDir, db = null, imagesDir, random }) {
  const root = path.resolve(publicDir);
  const api = db && {
    quiz: createQuiz(db, { random }),
    map: createMap(db),
  };
  const servable = db?.prepare(
    `SELECT file FROM image WHERE file = ? AND ${SERVABLE_IMAGE_SQL}`,
  );

  return async function handle(req, res) {
    const { pathname, searchParams } = new URL(
      req.url ?? "/",
      "http://localhost",
    );

    if (req.method !== "GET" && req.method !== "HEAD") {
      return send(res, 405, { error: "method-not-allowed" });
    }
    if (pathname === "/api/health") {
      return send(res, 200, { ok: true });
    }
    if (Object.hasOwn(API_ROUTES, pathname)) {
      if (!api) return send(res, 503, { error: "no-database" });
      const [status, body] = API_ROUTES[pathname](api, searchParams);
      return send(res, status, body, { "cache-control": "no-store" });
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

    if (pathname === "/" || pathname === "/index.html" || refOfPath(pathname)) {
      return servePage(req, res, refOfPath(pathname));
    }

    const file = pathname.startsWith(SHARED_PATH)
      ? inside(SHARED_DIR, pathname.slice(SHARED_PATH.length - 1))
      : inside(
          root,
          pathname.endsWith("/") ? pathname + "index.html" : pathname,
        );
    if (!file) return send(res, 404, { error: "not-found" });
    return serveFile(req, res, file);
  };

  /**
   * Answers with the page, its title and preview naming the node of
   * `/e/<ref>` (`previewOf`), or the site's own at `/`. A node the map does
   * not show answers 404 with the site's page, which still opens the map;
   * without a database, every node's page is the site's.
   *
   * @param {import("node:http").IncomingMessage} req
   * @param {import("node:http").ServerResponse} res
   * @param {string | null} ref
   */
  async function servePage(req, res, ref) {
    let html;
    try {
      html = await readFile(path.join(root, "index.html"), "utf8");
    } catch {
      return send(res, 404, { error: "not-found" });
    }
    const named = ref && api ? api.map.preview(ref) : null;
    const status = ref && api && !named ? 404 : 200;
    const page = pageOf(html, named ?? previewOf(null, {}), {
      origin: originOf(req),
      path: new URL(req.url ?? "/", "http://localhost").pathname,
    });
    res.writeHead(status, {
      "content-type": CONTENT_TYPES[".html"],
      "cache-control": "no-cache",
    });
    res.end(req.method === "HEAD" ? undefined : page);
  }
}

/**
 * The file a URL path names under a folder, or null when the path walks out
 * of it (`/../package.json`): refused, never served.
 *
 * @param {string} dir
 * @param {string} pathname Starting with `/`.
 * @returns {string | null}
 */
function inside(dir, pathname) {
  const root = path.resolve(dir);
  const file = path.resolve(root, "." + pathname);
  return file === root || file.startsWith(root + path.sep) ? file : null;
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
 * The API's routes (docs/API.md), each answering a query with a status and
 * a JSON body, from the quiz or the map over the database.
 *
 * @type {Record<string, (api: { quiz: ReturnType<typeof createQuiz>,
 *   map: ReturnType<typeof createMap> },
 *   params: URLSearchParams) => [number, unknown]>}
 */
const API_ROUTES = {
  "/api/catalog": ({ quiz }) => [200, quiz.catalog()],
  "/api/pool-size": ({ quiz }, params) => {
    const filters = filtersFrom(params);
    if ("error" in filters) return [400, filters];
    return [200, { available: quiz.poolSize(filters) }];
  },
  "/api/questions": ({ quiz }, params) => {
    const filters = filtersFrom(params);
    if ("error" in filters) return [400, filters];
    const asked = Number(params.get("count") ?? GAME_LENGTH.default);
    const count = Number.isInteger(asked)
      ? Math.min(Math.max(asked, 1), GAME_LENGTH.max)
      : GAME_LENGTH.default;
    const { questions, recycled } = quiz.questions(filters, {
      count,
      exclude: listOf(params, "exclude"),
    });
    if (questions.length === 0) return [404, { error: "no-question" }];
    return [
      200,
      { questions, requested: count, delivered: questions.length, recycled },
    ];
  },
  "/api/answer": ({ quiz }, params) => {
    const possession = params.get("possession");
    const fortune = params.get("fortune");
    const among = listOf(params, "among");
    let answer;
    if (possession) answer = quiz.answer({ possession });
    else if (fortune && among.length > 0) {
      answer = quiz.answer({ fortune, among });
    } else return [400, { error: "bad-request", param: "possession" }];
    return answer ? [200, answer] : [404, { error: "not-found" }];
  },
  "/api/map": ({ map }) => [200, map.graph()],
  "/api/map/node": ({ map }, params) => {
    const ref = params.get("ref");
    if (!ref) return [400, { error: "bad-request", param: "ref" }];
    const node = map.node(ref);
    return node ? [200, node] : [404, { error: "not-found" }];
  },
  "/api/map/edge": ({ map }, params) => {
    const key = {};
    for (const param of ["from", "to", "kind"]) {
      key[param] = params.get(param);
      if (!key[param]) return [400, { error: "bad-request", param }];
    }
    const edge = map.edge(key);
    return edge ? [200, edge] : [404, { error: "not-found" }];
  },
};

/**
 * The filters of a query string (`Filters` of quiz.js), or the error naming
 * the parameter that is wrong.
 *
 * @param {URLSearchParams} params
 * @returns {import("./quiz.js").Filters | { error: string, param: string }}
 */
function filtersFrom(params) {
  const guess = params.get("guess") ?? "fortune";
  if (!isGuess(guess)) return { error: "bad-request", param: "guess" };
  const clue = params.get("clue") ?? "all";
  if (!isClue(clue)) return { error: "bad-request", param: "clue" };
  const categories = listOf(params, "categories");
  if (!categories.every(isPossessionCategory)) {
    return { error: "bad-request", param: "categories" };
  }
  return { guess, clue, categories, fortunes: listOf(params, "fortunes") };
}

/**
 * A comma-separated list of a query string, empty when absent.
 *
 * @param {URLSearchParams} params
 * @param {string} name
 * @returns {string[]}
 */
function listOf(params, name) {
  return (params.get(name) ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value !== "")
    .slice(0, MAX_LIST);
}

/**
 * Answers with a JSON body.
 *
 * @param {import("node:http").ServerResponse} res
 * @param {number} status
 * @param {unknown} body
 * @param {Record<string, string>} [headers]
 */
function send(res, status, body, headers = {}) {
  res.writeHead(status, { "content-type": CONTENT_TYPES[".json"], ...headers });
  res.end(JSON.stringify(body));
}
