import { test } from "node:test";
import assert from "node:assert/strict";
import { openDatabase } from "../../src/db/database.js";
import { IMAGE_KINDS, isImageKind } from "../../src/shared/image-kinds.js";

test("every kind has a French label, a fit, and a property but the article's", () => {
  for (const [code, kind] of Object.entries(IMAGE_KINDS)) {
    assert.ok(isImageKind(code));
    if (code === "article") assert.equal(kind.property, null);
    else assert.match(kind.property, /^P\d+$/);
    assert.equal(typeof kind.label, "string");
    assert.ok(["cover", "contain"].includes(kind.fit));
  }
  assert.equal(
    Object.keys(IMAGE_KINDS).at(-1),
    "article",
    "the fallback comes last in the order a node shows its images",
  );
  assert.equal(isImageKind("banner"), false);
  assert.equal(isImageKind("toString"), false);
});

test("the schema accepts exactly the kinds of the table", () => {
  const db = openDatabase(":memory:");
  db.exec(
    "INSERT INTO entity (id, qid, kind, label) VALUES (1, 'Q1', 'x', 'x')",
  );
  const insert = db.prepare(
    `INSERT INTO image (entity_id, kind, file, commons_url, retrieved_on)
     VALUES (1, ?, ?, 'https://commons.wikimedia.org/', '2026-12-02')`,
  );
  for (const kind of Object.keys(IMAGE_KINDS)) insert.run(kind, `${kind}.png`);
  assert.throws(() => insert.run("banner", "banner.png"), /CHECK/);
  db.close();
});
