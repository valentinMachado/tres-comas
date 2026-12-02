import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { createApp } from "../../src/server/app.js";

const publicDir = fileURLToPath(new URL("../../public/", import.meta.url));
let server;
let base;

before(async () => {
  server = createServer(createApp({ publicDir }));
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://localhost:${server.address().port}`;
});

after(() => server.close());

test("GET /api/health answers ok", async () => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
});

test("GET / serves public/index.html as HTML", async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^text\/html/);
  assert.match(await res.text(), /Les sources du ruissellement/);
});

test("an unknown API route answers 404 in JSON", async () => {
  const res = await fetch(`${base}/api/nothing`);
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: "not-found" });
});

test("a path walking out of public/ is refused", async () => {
  const res = await fetch(`${base}/%2e%2e/package.json`);
  assert.equal(res.status, 404);
});

test("GET /shared/ serves src/shared/ as JavaScript, for the page", async () => {
  const res = await fetch(`${base}/shared/questions.js`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^text\/javascript/);
  assert.match(await res.text(), /export const CLUES/);
});

test("a path walking out of src/shared/ is refused", async () => {
  for (const walk of [
    "/shared/%2e%2e/server/app.js",
    "/shared/..%2f..%2fpackage.json",
  ]) {
    const res = await fetch(`${base}${walk}`);
    assert.equal(res.status, 404, walk);
  }
});

test("a write method answers 405", async () => {
  const res = await fetch(`${base}/`, { method: "POST" });
  assert.equal(res.status, 405);
});
