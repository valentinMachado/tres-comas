import { test } from "node:test";
import assert from "node:assert/strict";
import { createHttp } from "../../src/crawl/http.js";

/** A fetch answering from a list of responses. */
function scriptedFetch(responses) {
  let calls = 0;
  const fetch = async () => {
    calls++;
    const {
      status = 200,
      body = {},
      bytes = new Uint8Array(),
    } = responses.shift();
    return {
      status,
      ok: status >= 200 && status < 300,
      headers: new Headers(),
      json: async () => body,
      arrayBuffer: async () => bytes.buffer,
    };
  };
  return { fetch, calls: () => calls };
}

const URL_A = new URL("https://upload.wikimedia.org/a.png");

test("every request is preceded by the pause", async () => {
  const sleeps = [];
  const { fetch } = scriptedFetch([{ body: {} }, { bytes: new Uint8Array(1) }]);
  const http = createHttp({
    userAgent: "test-agent/1",
    fetch,
    pauseMs: 250,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  });
  await http.json(URL_A);
  await http.bytes(URL_A, 10);
  assert.deepEqual(sleeps, [250, 250]);
});

test("bytes are retried on a server error and refused past their limit", async () => {
  const { fetch, calls } = scriptedFetch([
    { status: 503 },
    { bytes: new Uint8Array([7, 8]) },
    { bytes: new Uint8Array(11) },
  ]);
  const http = createHttp({ userAgent: "t", fetch, sleep: async () => {} });
  assert.deepEqual(await http.bytes(URL_A, 10), new Uint8Array([7, 8]));
  assert.equal(calls(), 2);
  await assert.rejects(http.bytes(URL_A, 10), /11 bytes, over 10/);
});

test("a server lagged past the retries is an error", async () => {
  const lagged = { body: { error: { code: "maxlag", info: "lagged" } } };
  const { fetch, calls } = scriptedFetch([lagged, lagged, lagged]);
  const http = createHttp({
    userAgent: "t",
    fetch,
    sleep: async () => {},
    retries: 2,
  });
  await assert.rejects(http.json(URL_A), /still lagged/);
  assert.equal(calls(), 3);
});
