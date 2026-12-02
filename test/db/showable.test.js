import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  SERVABLE_IMAGE_SQL,
  SHOWABLE_EDGE_SQL,
  isServableImage,
  isShowableEdge,
} from "../../src/db/showable.js";
import { openDatabase } from "../../src/db/database.js";

/** Every combination of the values that decide whether an edge is shown. */
const EDGES = ["candidate", "confirmed", "rejected"].flatMap((status) =>
  [null, "", "https://example.org/article"].flatMap((source_url) =>
    [null, "2026-12-02"].map((checked_on) => ({
      status,
      source_url,
      checked_on,
    })),
  ),
);

test("only a confirmed edge with a source and a date is showable", () => {
  const showable = EDGES.filter(isShowableEdge);
  assert.deepEqual(showable, [
    {
      status: "confirmed",
      source_url: "https://example.org/article",
      checked_on: "2026-12-02",
    },
  ]);
});

test("the SQL condition selects the edges the function accepts", () => {
  // A bare table, without the schema's CHECKs, so every combination fits.
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE edge (id INTEGER PRIMARY KEY, status TEXT, source_url TEXT, checked_on TEXT)",
  );
  const insert = db.prepare(
    "INSERT INTO edge (status, source_url, checked_on) VALUES (?, ?, ?)",
  );
  for (const e of EDGES) insert.run(e.status, e.source_url, e.checked_on);
  const bySql = db
    .prepare(`SELECT id FROM edge WHERE ${SHOWABLE_EDGE_SQL} ORDER BY id`)
    .all()
    .map((row) => row.id);
  const byFunction = EDGES.flatMap((e, i) =>
    isShowableEdge(e) ? [i + 1] : [],
  );
  assert.deepEqual(bySql, byFunction);
  db.close();
});

test("the SQL condition runs against the real schema", () => {
  const db = openDatabase(":memory:");
  const [a, b] = ["Q1", "Q2"].map(
    (qid) =>
      db
        .prepare("INSERT INTO entity (qid, kind, label) VALUES (?, 'x', ?)")
        .run(qid, qid).lastInsertRowid,
  );
  db.prepare(
    `INSERT INTO edge (from_id, to_id, kind, status, origin, source_url, checked_on)
     VALUES (?, ?, 'owns', 'confirmed', 'curation', 'https://example.org', '2026-12-02'),
            (?, ?, 'board_of', 'candidate', 'wikidata', NULL, NULL)`,
  ).run(a, b, a, b);
  const kinds = db
    .prepare(`SELECT kind FROM edge WHERE ${SHOWABLE_EDGE_SQL}`)
    .all()
    .map((row) => row.kind);
  assert.deepEqual(kinds, ["owns"]);
  db.close();
});

test("an image is servable only with its licence, in SQL as in code", () => {
  const images = [
    { license: null },
    { license: "" },
    { license: "CC BY-SA 4.0" },
  ];
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE image (id INTEGER PRIMARY KEY, license TEXT)");
  const insert = db.prepare("INSERT INTO image (license) VALUES (?)");
  for (const image of images) insert.run(image.license);
  const bySql = db
    .prepare(`SELECT id FROM image WHERE ${SERVABLE_IMAGE_SQL} ORDER BY id`)
    .all()
    .map((row) => row.id);
  assert.deepEqual(bySql, [3]);
  assert.deepEqual(images.map(isServableImage), [false, false, true]);
  db.close();
});
