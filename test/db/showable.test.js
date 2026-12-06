import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  SERVABLE_IMAGE_SQL,
  SHOWABLE_EDGE_SQL,
  isServableImage,
  SHOWABLE_FIGURE_SQL,
  isShowableFact,
} from "../../src/db/showable.js";
import { openDatabase } from "../../src/db/database.js";

/** Every combination of the values that decide whether an edge is shown. */
const EDGES = ["candidate", "confirmed", "rejected"].flatMap((status) =>
  [[], [["share_pct"]], [["fact"]], [["share_pct"], ["fact", "controls"]]].map(
    (establishes) => ({
      status,
      sources: establishes.map((names) => ({
        url: "https://example.org/article",
        checked_on: "2026-12-02",
        establishes: names,
      })),
    }),
  ),
);

test("only a confirmed fact with a source of the fact itself is showable", () => {
  const showable = EDGES.filter(isShowableFact);
  assert.deepEqual(
    showable.map((e) => e.sources.map((s) => s.establishes)),
    [[["fact"]], [["share_pct"], ["fact", "controls"]]],
  );
  for (const edge of showable) assert.equal(edge.status, "confirmed");
});

for (const [table, sql] of [
  ["edge", SHOWABLE_EDGE_SQL],
  ["figure", SHOWABLE_FIGURE_SQL],
]) {
  test(`the SQL condition of a ${table} selects the rows the function accepts`, () => {
    // A bare schema, without the real one's CHECKs, so every combination fits.
    const db = new DatabaseSync(":memory:");
    db.exec(`
      CREATE TABLE ${table} (id INTEGER PRIMARY KEY, status TEXT);
      CREATE TABLE source (${table}_id INTEGER, establishes TEXT);
    `);
    const insert = db.prepare(
      `INSERT INTO ${table} (id, status) VALUES (?, ?)`,
    );
    const source = db.prepare(
      `INSERT INTO source (${table}_id, establishes) VALUES (?, ?)`,
    );
    EDGES.forEach((e, i) => {
      insert.run(i + 1, e.status);
      for (const s of e.sources) {
        source.run(i + 1, JSON.stringify(s.establishes));
      }
    });
    const bySql = db
      .prepare(`SELECT id FROM ${table} WHERE ${sql} ORDER BY id`)
      .all()
      .map((row) => row.id);
    const byFunction = EDGES.flatMap((e, i) =>
      isShowableFact(e) ? [i + 1] : [],
    );
    assert.deepEqual(bySql, byFunction);
    db.close();
  });
}

test("the SQL conditions run against the real schema", () => {
  const db = openDatabase(":memory:");
  const [a, b] = ["Q1", "Q2"].map(
    (qid) =>
      db
        .prepare("INSERT INTO entity (qid, kind, label) VALUES (?, 'x', ?)")
        .run(qid, qid).lastInsertRowid,
  );
  db.prepare(
    `INSERT INTO edge (id, from_id, to_id, kind, status, origin)
     VALUES (1, ?, ?, 'owns', 'confirmed', 'curation'),
            (2, ?, ?, 'board_of', 'candidate', 'wikidata')`,
  ).run(a, b, a, b);
  db.exec(`INSERT INTO source (edge_id, position, url, checked_on, establishes)
           VALUES (1, 1, 'https://example.org', '2026-12-02', '["fact"]')`);
  const kinds = db
    .prepare(`SELECT kind FROM edge WHERE ${SHOWABLE_EDGE_SQL}`)
    .all()
    .map((row) => row.kind);
  assert.deepEqual(kinds, ["owns"]);
  db.exec(`INSERT INTO figure (id, entity_id, measure, period, amount, currency, status, origin)
           VALUES (1, ${b}, 'revenue', '2024', 1e9, 'EUR', 'confirmed', 'curation'),
                  (2, ${b}, 'revenue', '2023', 9e8, 'EUR', 'candidate', 'wikidata')`);
  db.exec(`INSERT INTO source (figure_id, position, url, checked_on, establishes)
           VALUES (1, 1, 'https://example.org', '2026-12-06', '["fact"]')`);
  const periods = db
    .prepare(`SELECT period FROM figure WHERE ${SHOWABLE_FIGURE_SQL}`)
    .all()
    .map((row) => row.period);
  assert.deepEqual(periods, ["2024"]);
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
