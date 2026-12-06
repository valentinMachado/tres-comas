import { test } from "node:test";
import assert from "node:assert/strict";
import { createHttp } from "../../src/crawl/http.js";
import { createWikidata } from "../../src/crawl/wikidata.js";

/** A fetch answering from a list of responses, recording each request. */
function scriptedFetch(responses) {
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url: new URL(url), init });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    const { status = 200, body = {}, headers = {} } = next;
    return {
      status,
      ok: status >= 200 && status < 300,
      headers: new Headers(headers),
      json: async () => body,
    };
  };
  return { fetch, requests };
}

function client(fetch, sleeps = []) {
  const http = createHttp({
    userAgent: "test-agent/1",
    fetch,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  });
  return createWikidata({ http });
}

test("entities are asked in one request, with the user agent and maxlag", async () => {
  const { fetch, requests } = scriptedFetch([
    {
      body: {
        entities: {
          Q1: { id: "Q1", labels: {} },
          Q2: { id: "Q2", missing: "" },
          Q3: { id: "Q30", labels: {} },
        },
      },
    },
  ]);
  const result = await client(fetch).entities(["Q1", "Q2", "Q3"]);
  assert.deepEqual([...result.keys()], ["Q1", "Q3"], "a missing one is out");
  assert.equal(result.get("Q3").id, "Q30", "a redirect keeps the QID asked");
  const [{ url, init }] = requests;
  assert.equal(url.searchParams.get("ids"), "Q1|Q2|Q3");
  assert.equal(url.searchParams.get("maxlag"), "5");
  assert.equal(url.searchParams.get("languages"), "fr|mul|en");
  assert.equal(url.searchParams.get("sitefilter"), "frwiki");
  assert.match(url.searchParams.get("props"), /sitelinks/);
  assert.equal(init.headers["User-Agent"], "test-agent/1");
});

test("more than fifty entities at once are refused", async () => {
  const qids = Array.from({ length: 51 }, (_, i) => `Q${i + 1}`);
  await assert.rejects(client(async () => {}).entities(qids), /at most 50/);
});

test("a 429, a 503, a lagged server and a network error are retried", async () => {
  const sleeps = [];
  const { fetch, requests } = scriptedFetch([
    { status: 429, headers: { "retry-after": "7" } },
    { status: 503 },
    { body: { error: { code: "maxlag", info: "lagged" } } },
    new Error("socket hang up"),
    { body: { entities: { Q1: { id: "Q1" } } } },
  ]);
  const result = await client(fetch, sleeps).entities(["Q1"]);
  assert.equal(result.size, 1);
  assert.equal(requests.length, 5);
  assert.ok(sleeps.includes(7000), "Retry-After is honoured");
});

test("it gives up after its retries, and at once on a client error", async () => {
  const failing = scriptedFetch(
    Array.from({ length: 5 }, () => ({ status: 500 })),
  );
  await assert.rejects(client(failing.fetch).entities(["Q1"]), /HTTP 500/);
  assert.equal(failing.requests.length, 5);

  const refused = scriptedFetch([{ status: 403 }]);
  await assert.rejects(client(refused.fetch).entities(["Q1"]), /HTTP 403/);
  assert.equal(refused.requests.length, 1);

  const apiError = scriptedFetch([
    { body: { error: { code: "no-such-entity", info: "nope" } } },
  ]);
  await assert.rejects(
    client(apiError.fetch).entities(["Q1"]),
    /no-such-entity/,
  );
});

test("ownedBy asks SPARQL for the current holdings of all owners at once", async () => {
  const { fetch, requests } = scriptedFetch([
    {
      body: {
        results: {
          bindings: [
            {
              item: { value: "http://www.wikidata.org/entity/Q10" },
              owner: { value: "http://www.wikidata.org/entity/Q1" },
            },
            { item: { value: "_:blank" }, owner: { value: "x" } },
          ],
        },
      },
    },
  ]);
  const pairs = await client(fetch).ownedBy(["Q1", "Q2"]);
  assert.deepEqual(pairs, [{ item: "Q10", owner: "Q1" }]);
  const query = requests[0].url.searchParams.get("query");
  assert.match(query, /VALUES \?owner \{ wd:Q1 wd:Q2 \}/);
  assert.match(query, /pq:P582/, "ended holdings are left out");
  assert.deepEqual(await client(fetch).ownedBy([]), [], "no owner, no request");
});
