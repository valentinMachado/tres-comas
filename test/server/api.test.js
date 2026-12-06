import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { createApp } from "../../src/server/app.js";
import { quizDatabase, seededRandom } from "../helpers/quiz.js";

const publicDir = fileURLToPath(new URL("../../public/", import.meta.url));
let db;
let server;
let base;

/** Serves an app on a free port, and returns its base URL. */
async function listen(app) {
  const listening = createServer(app);
  await new Promise((resolve) => listening.listen(0, resolve));
  return [listening, `http://localhost:${listening.address().port}`];
}

/** GETs a path, and returns the status, the headers and the JSON body. */
async function get(path, at = base) {
  const res = await fetch(at + path);
  return { status: res.status, headers: res.headers, body: await res.json() };
}

before(async () => {
  db = quizDatabase();
  [server, base] = await listen(
    createApp({ publicDir, db, random: seededRandom() }),
  );
});

after(() => {
  server.close();
  db.close();
});

test("GET /api/questions draws a game, never cached", async () => {
  const { status, headers, body } = await get(
    "/api/questions?count=3&categories=media",
  );
  assert.equal(status, 200);
  assert.equal(headers.get("cache-control"), "no-store");
  assert.equal(body.requested, 3);
  assert.equal(body.delivered, 3);
  assert.equal(body.recycled, false);
  for (const q of body.questions) {
    assert.equal(q.guess, "fortune");
    assert.equal(q.clue, "all");
    assert.equal(q.shown.category, "media");
    assert.equal(q.choices.length, 4);
  }
});

test("GET /api/questions reads every filter from the query string", async () => {
  const { body } = await get(
    "/api/questions?guess=possession&clue=label&fortunes=Q4&exclude=Q1,Q2",
  );
  assert.deepEqual(
    body.questions.map((q) => q.shown.ref),
    ["Q4"],
  );
  for (const c of body.questions[0].choices) {
    assert.equal(c.description, null);
    assert.equal(typeof c.label, "string");
  }
});

test("a count out of bounds is brought within them", async () => {
  const { body } = await get("/api/questions?count=0");
  assert.equal(body.requested, 1);
  const many = await get("/api/questions?count=1000");
  assert.equal(many.body.requested, 50);
  assert.equal(many.body.delivered, 7);
});

test("a filter the quiz does not know answers 400, naming it", async () => {
  for (const [query, param] of [
    ["guess=owner", "guess"],
    ["clue=sound", "clue"],
    ["categories=media,cars", "categories"],
    // A link of a chain is never asked, so it is no filter either.
    ["categories=media,holding", "categories"],
  ]) {
    const { status, body } = await get(`/api/questions?${query}`);
    assert.equal(status, 400, query);
    assert.deepEqual(body, { error: "bad-request", param });
    assert.equal((await get(`/api/pool-size?${query}`)).status, 400);
  }
});

test("filters leaving no question answer 404", async () => {
  const { status, body } = await get("/api/questions?categories=wine");
  assert.equal(status, 404);
  assert.deepEqual(body, { error: "no-question" });
});

test("GET /api/pool-size counts the questions the filters allow", async () => {
  assert.deepEqual((await get("/api/pool-size")).body, { available: 7 });
  assert.deepEqual(
    (await get("/api/pool-size?categories=retail,family")).body,
    {
      available: 2,
    },
  );
});

test("GET /api/catalog gives the counts by category and the fortunes", async () => {
  const { status, body } = await get("/api/catalog");
  assert.equal(status, 200);
  assert.equal(body.categories.media, 4);
  assert.equal(body.fortunes.length, 5);
});

test("GET /api/answer answers either way, and refuses a question it cannot make out", async () => {
  const forward = await get("/api/answer?possession=Q11");
  assert.equal(forward.status, 200);
  assert.equal(forward.body.fortune.ref, "Q1");
  assert.equal(forward.body.chain.length, 2);

  const reverse = await get("/api/answer?fortune=Q4&among=Q11,Q14,Q15,Q12");
  assert.equal(reverse.body.possession.ref, "Q14");

  assert.equal((await get("/api/answer?possession=Q16")).status, 404);
  assert.equal((await get("/api/answer?fortune=Q4")).status, 400);
  assert.equal((await get("/api/answer")).status, 400);
});

test("GET /api/map gives the whole map, laid out, never cached", async () => {
  const { status, headers, body } = await get("/api/map");
  assert.equal(status, 200);
  assert.equal(headers.get("cache-control"), "no-store");
  assert.equal(body.nodes.filter((node) => node.fortune).length, 5);
  for (const node of body.nodes) {
    assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y), node.ref);
  }
  assert.ok(body.edges.length > 0);
});

test("GET /api/map/node gives a node's detail, or says why not", async () => {
  const { status, body } = await get("/api/map/node?ref=Q11");
  assert.equal(status, 200);
  assert.equal(body.label, "Le Quotidien");

  const missing = await get("/api/map/node");
  assert.equal(missing.status, 400);
  assert.deepEqual(missing.body, { error: "bad-request", param: "ref" });
  const unknown = await get("/api/map/node?ref=Q999");
  assert.equal(unknown.status, 404);
  assert.deepEqual(unknown.body, { error: "not-found" });
});

test("GET /api/map/edge gives an edge's detail, or says why not", async () => {
  const { status, body } = await get("/api/map/edge?from=Q5&to=Q14&kind=owns");
  assert.equal(status, 200);
  assert.equal(body.share_pct, 49);

  const missing = await get("/api/map/edge?from=Q5&to=Q14");
  assert.equal(missing.status, 400);
  assert.deepEqual(missing.body, { error: "bad-request", param: "kind" });
  const reversed = await get("/api/map/edge?from=Q14&to=Q5&kind=owns");
  assert.equal(reversed.status, 404);
});

/** The content of a page's meta tag. */
const metaOf = (html, name) =>
  new RegExp(`(?:name|property)="${name}"\\s+content="([^"]*)"`).exec(
    html,
  )?.[1];

test("GET /e/<ref> serves the page titled with the node, its preview absolute", async () => {
  const res = await fetch(`${base}/e/Q11`, {
    headers: { "x-forwarded-proto": "https" },
  });
  const origin = base.replace("http:", "https:");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^text\/html/);
  const html = await res.text();
  assert.match(
    html,
    /<title>Qui possède Le Quotidien \? · Tres Comas<\/title>/,
  );
  assert.equal(metaOf(html, "og:title"), "Qui possède Le Quotidien ?");
  assert.match(metaOf(html, "og:description"), /^Le Quotidien, sur la carte/);
  assert.equal(metaOf(html, "description"), metaOf(html, "og:description"));
  assert.equal(metaOf(html, "og:url"), `${origin}/e/Q11`);
  assert.equal(metaOf(html, "og:image"), `${origin}/og.png`);
  assert.ok(html.includes('src="/js/main.js"'), "the page's own script");
});

test("GET / carries the site's preview, and an unknown node 404s with it", async () => {
  const home = await (await fetch(`${base}/`)).text();
  assert.match(home, /<title>Tres Comas<\/title>/);
  assert.match(metaOf(home, "og:image"), /^http:\/\/localhost:\d+\/og\.png$/);
  const unknown = await fetch(`${base}/e/Q999`);
  assert.equal(unknown.status, 404);
  assert.match(await unknown.text(), /<title>Tres Comas<\/title>/);
  const head = await fetch(`${base}/e/Q1`, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
});

test("the site's preview image is served", async () => {
  const res = await fetch(`${base}/og.png`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/png");
});

test("without a database, the quiz answers 503 and the page is still served", async () => {
  const [bare, url] = await listen(createApp({ publicDir }));
  try {
    for (const path of [
      "/api/questions",
      "/api/catalog",
      "/api/answer",
      "/api/map",
      "/api/map/node?ref=Q1",
      "/api/map/edge?from=Q1&to=Q10&kind=owns",
    ]) {
      const { status, body } = await get(path, url);
      assert.equal(status, 503, path);
      assert.deepEqual(body, { error: "no-database" });
    }
    assert.equal((await fetch(`${url}/`)).status, 200);
    const page = await fetch(`${url}/e/Q1`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /<title>Tres Comas<\/title>/);
  } finally {
    bare.close();
  }
});
