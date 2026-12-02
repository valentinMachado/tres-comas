import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openDatabase } from "../../src/db/database.js";
import { createApp } from "../../src/server/app.js";

const publicDir = fileURLToPath(new URL("../../public/", import.meta.url));
let dir;
let db;
let server;
let base;

/** Serves an app on a free port, and returns its base URL. */
async function listen(app) {
  const listening = createServer(app);
  await new Promise((resolve) => listening.listen(0, resolve));
  return [listening, `http://localhost:${listening.address().port}`];
}

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "ruissellement-served-"));
  db = openDatabase(":memory:");
  db.exec(`
    INSERT INTO entity (id, qid, kind, label) VALUES (1, 'Q1', 'media', 'Le Journal');
    INSERT INTO image (entity_id, kind, file, commons_url, license, author, retrieved_on) VALUES
      (1, 'logo', 'Q1-logo-0123456789ab.png', 'https://commons.wikimedia.org/wiki/File:A.svg',
       'Public domain', NULL, '2026-12-02'),
      (1, 'picture', 'Q1-picture-0123456789ab.jpg', 'https://commons.wikimedia.org/wiki/File:B.jpg',
       NULL, 'Inconnu', '2026-12-02');
  `);
  await writeFile(path.join(dir, "Q1-logo-0123456789ab.png"), "logo bytes");
  await writeFile(path.join(dir, "Q1-picture-0123456789ab.jpg"), "picture");
  await writeFile(path.join(dir, "Q2-logo-0123456789ab.png"), "no row");
  [server, base] = await listen(createApp({ publicDir, db, imagesDir: dir }));
});

after(async () => {
  server.close();
  db.close();
  await rm(dir, { recursive: true, force: true });
});

test("an image with its licence is served from the disk, cached for good", async () => {
  const res = await fetch(`${base}/images/Q1-logo-0123456789ab.png`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/png");
  assert.match(res.headers.get("cache-control"), /immutable/);
  assert.equal(await res.text(), "logo bytes");
});

test("an image without a licence, or without a row, is not served", async () => {
  for (const file of [
    "Q1-picture-0123456789ab.jpg",
    "Q2-logo-0123456789ab.png",
    "..%2F..%2Fpackage.json",
  ]) {
    const res = await fetch(`${base}/images/${file}`);
    assert.equal(res.status, 404, file);
  }
});

test("without a database, no image is served and the page still is", async () => {
  const [bare, url] = await listen(createApp({ publicDir }));
  try {
    const image = await fetch(`${url}/images/Q1-logo-0123456789ab.png`);
    assert.equal(image.status, 404);
    assert.equal((await fetch(`${url}/`)).status, 200);
  } finally {
    bare.close();
  }
});
