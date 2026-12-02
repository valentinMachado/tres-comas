import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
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

/** The paths a module imports, resolved as the browser would from `url`. */
function importsOf(source, url) {
  return [...source.matchAll(/^\s*import\s[^"']*["']([^"']+)["']/gm)].map(
    ([, spec]) => new URL(spec, url).pathname,
  );
}

test("the page links its style and script, and both are served", async () => {
  const html = await (await fetch(`${base}/`)).text();
  for (const path of ["/css/studio.css", "/js/main.js"]) {
    assert.ok(html.includes(path), path);
    const res = await fetch(base + path);
    assert.equal(res.status, 200, path);
  }
});

test("every module the page imports is served, src/shared/ included", async () => {
  const pending = (await readdir(`${publicDir}js`)).map((f) => `/js/${f}`);
  const seen = new Set();
  while (pending.length > 0) {
    const path = pending.pop();
    if (seen.has(path)) continue;
    seen.add(path);
    const res = await fetch(base + path);
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get("content-type"), /^text\/javascript/, path);
    pending.push(...importsOf(await res.text(), base + path));
  }
  assert.ok([...seen].some((path) => path.startsWith("/shared/")));
});

test("the page's scripts never reach the server's code, only src/shared/", async () => {
  for (const file of await readdir(`${publicDir}js`)) {
    const source = await readFile(`${publicDir}js/${file}`, "utf8");
    for (const path of importsOf(source, `${base}/js/${file}`)) {
      assert.match(path, /^\/(js|shared)\//, `${file} imports ${path}`);
    }
  }
});
