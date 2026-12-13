import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  SCHEMA_VERSION,
  imagesDirOf,
  migrate,
  openDatabase,
  schemaVersion,
} from "../../src/db/database.js";
import { MIGRATIONS } from "../../src/db/migrations.js";

let dir;
let count = 0;

/** A path to a new database file in this run's temporary folder, never data/. */
function freshFile() {
  return path.join(dir, `test-${++count}.sqlite`);
}

/** The schema as SQLite records it, to compare before and after a migrate. */
function schemaOf(db) {
  return db
    .prepare("SELECT type, name, sql FROM sqlite_master ORDER BY name")
    .all();
}

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "tres-comas-db-"));
});

after(async () => {
  await rm(dir, { recursive: true, force: true });
});

test("a new file is brought to the current schema", () => {
  const db = openDatabase(freshFile());
  assert.equal(schemaVersion(db), SCHEMA_VERSION);
  const tables = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    )
    .all()
    .map((row) => row.name);
  assert.deepEqual(tables, [
    "crawl_checkpoint",
    "edge",
    "entity",
    "figure",
    "fortune",
    "fortune_estimate",
    "image",
    "place",
    "source",
  ]);
  db.close();
});

test("migrating again changes nothing and keeps the rows", () => {
  const file = freshFile();
  let db = openDatabase(file);
  db.prepare("INSERT INTO entity (qid, kind, label) VALUES (?, ?, ?)").run(
    "Q1",
    "media",
    "Le Journal",
  );
  const schema = schemaOf(db);
  assert.equal(migrate(db), SCHEMA_VERSION);
  db.close();

  db = openDatabase(file);
  assert.deepEqual(schemaOf(db), schema);
  assert.equal(db.prepare("SELECT count(*) AS n FROM entity").get().n, 1);
  db.close();
});

test("read-only, a database not yet migrated is refused", () => {
  const file = freshFile();
  new DatabaseSync(file).close();
  assert.throws(
    () => openDatabase(file, { readOnly: true }),
    /schema version 0/,
  );
});

test("read-only, a migrated database opens and cannot be written", () => {
  const file = freshFile();
  openDatabase(file).close();
  const db = openDatabase(file, { readOnly: true });
  assert.throws(() =>
    db
      .prepare("INSERT INTO entity (slug, kind, label) VALUES ('x', 'y', 'z')")
      .run(),
  );
  db.close();
});

test("a database newer than the code is refused", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`);
  assert.throws(() => migrate(db), /newer than this code/);
  db.close();
});

test("the schema enforces what the data model requires", () => {
  const db = openDatabase(":memory:");
  const entity = db.prepare(
    "INSERT INTO entity (qid, slug, kind, label) VALUES (?, ?, ?, ?)",
  );
  assert.throws(
    () => entity.run(null, null, "brand", "Sans nom"),
    /CHECK/,
    "an entity needs a QID or a slug",
  );
  const owner = entity.run("Q10", null, "family", "Famille").lastInsertRowid;
  const held = entity.run(null, "journal", "media", "Journal").lastInsertRowid;

  const edge = db.prepare(
    `INSERT INTO edge (from_id, to_id, kind, status, origin, checked_on)
     VALUES (?, ?, 'owns', ?, 'curation', ?)`,
  );
  assert.throws(
    () => edge.run(owner, held, "rejected", null),
    /CHECK/,
    "a rejection is dated",
  );
  assert.throws(
    () => edge.run(owner, held, "rejected", "2026"),
    /CHECK/,
    "checked_on is a full day",
  );
  assert.throws(
    () => edge.run(owner, 9999, "candidate", null),
    /FOREIGN KEY/,
    "foreign keys are enforced",
  );
  const edgeId = edge.run(owner, held, "confirmed", null).lastInsertRowid;
  assert.throws(
    () => edge.run(owner, held, "rejected", "2026-12-02"),
    /UNIQUE/,
    "one edge per from, to and kind",
  );

  const source = db.prepare(
    `INSERT INTO source (edge_id, fortune_id, position, url, checked_on, establishes)
     VALUES (?, ?, ?, 'https://example.org', ?, ?)`,
  );
  assert.throws(
    () => source.run(null, null, 1, "2026-12-02", '["fact"]'),
    /CHECK/,
    "a source is the source of one fact",
  );
  assert.throws(
    () => source.run(edgeId, owner, 1, "2026-12-02", '["fact"]'),
    /CHECK/,
    "of one fact only",
  );
  assert.throws(
    () => source.run(edgeId, null, 1, "2026-12-02", '"fact"'),
    /CHECK/,
    "what it establishes is a list",
  );
  assert.throws(
    () => source.run(edgeId, null, 1, "2026-12", '["fact"]'),
    /CHECK/,
    "its checked_on is a full day",
  );
  source.run(edgeId, null, 1, "2026-12-02", '["fact"]');
  assert.throws(
    () => source.run(edgeId, null, 1, "2026-12-02", '["share_pct"]'),
    /UNIQUE/,
    "one source per number",
  );
  db.close();
});

test("a database of the one-source schema keeps its rows, its sources moved", () => {
  const db = new DatabaseSync(":memory:");
  migrate(db, MIGRATIONS.slice(0, 2));
  db.exec(`
    INSERT INTO entity (id, qid, kind, label) VALUES
      (1, 'Q1', 'person', 'Personne'), (2, 'Q2', 'media', 'Journal'), (3, 'Q3', 'media', 'Revue');
    INSERT INTO fortune (entity_id, label, source_url, checked_on)
      VALUES (1, 'Personne et sa famille', 'https://example.org/ranking', '2026-11-01');
    INSERT INTO fortune_estimate (fortune_id, ranking, year, amount_eur, source_url, checked_on)
      VALUES (1, 'challenges', 2026, 1000000000, 'https://example.org/2026', '2026-07-01');
    INSERT INTO edge (id, from_id, to_id, kind, share_pct, controls, status, origin,
                      wikidata_statement, source_url, checked_on) VALUES
      (7, 1, 2, 'owns', 51, 1, 'confirmed', 'wikidata', 'Q1$abc', 'https://example.org/a', '2026-12-01'),
      (8, 1, 3, 'owns', NULL, 0, 'rejected', 'wikidata', NULL, NULL, '2026-12-02'),
      (9, 2, 3, 'owns', 10, 0, 'candidate', 'wikidata', NULL, NULL, NULL);
  `);
  migrate(db);

  assert.deepEqual(
    db
      .prepare(
        "SELECT id, share_pct, controls, status, wikidata_statement, checked_on FROM edge ORDER BY id",
      )
      .all()
      .map((row) => ({ ...row })),
    [
      {
        id: 7,
        share_pct: 51,
        controls: 1,
        status: "confirmed",
        wikidata_statement: "Q1$abc",
        checked_on: null,
      },
      {
        id: 8,
        share_pct: null,
        controls: 0,
        status: "rejected",
        wikidata_statement: null,
        checked_on: "2026-12-02",
      },
      {
        id: 9,
        share_pct: 10,
        controls: 0,
        status: "candidate",
        wikidata_statement: null,
        checked_on: null,
      },
    ],
  );
  assert.deepEqual(
    db
      .prepare(
        "SELECT edge_id, fortune_id, estimate_id, position, url, checked_on, establishes FROM source ORDER BY id",
      )
      .all()
      .map((row) => ({ ...row })),
    [
      {
        edge_id: 7,
        fortune_id: null,
        estimate_id: null,
        position: 1,
        url: "https://example.org/a",
        checked_on: "2026-12-01",
        establishes: '["fact"]',
      },
      {
        edge_id: null,
        fortune_id: 1,
        estimate_id: null,
        position: 1,
        url: "https://example.org/ranking",
        checked_on: "2026-11-01",
        establishes: '["fact"]',
      },
      {
        edge_id: null,
        fortune_id: null,
        estimate_id: 1,
        position: 1,
        url: "https://example.org/2026",
        checked_on: "2026-07-01",
        establishes: '["fact"]',
      },
    ],
  );
  assert.equal(
    db.prepare("SELECT amount_eur FROM fortune_estimate").get().amount_eur,
    1000000000,
  );
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  db.close();
});

test("a database of schema 4 keeps its sources, and its edges gain a price", () => {
  const db = new DatabaseSync(":memory:");
  migrate(db, MIGRATIONS.slice(0, 4));
  db.exec(`
    INSERT INTO entity (id, qid, kind, label) VALUES
      (1, 'Q1', 'person', 'Personne'), (2, 'Q2', 'media', 'Journal');
    INSERT INTO edge (id, from_id, to_id, kind, controls, status, origin)
      VALUES (7, 1, 2, 'owns', 1, 'confirmed', 'curation');
    INSERT INTO source (id, edge_id, position, url, title, checked_on, establishes)
      VALUES (3, 7, 1, 'https://example.org/a', 'Le Journal', '2026-12-01', '["fact"]');
  `);
  migrate(db);

  assert.deepEqual(
    { ...db.prepare("SELECT * FROM source").get() },
    {
      id: 3,
      edge_id: 7,
      fortune_id: null,
      estimate_id: null,
      figure_id: null,
      position: 1,
      url: "https://example.org/a",
      title: "Le Journal",
      published_on: null,
      checked_on: "2026-12-01",
      establishes: '["fact"]',
    },
  );
  assert.deepEqual(
    { ...db.prepare("SELECT price_amount, price_currency FROM edge").get() },
    { price_amount: null, price_currency: null },
  );
  db.exec(`INSERT INTO figure (id, entity_id, measure, period, amount, currency, origin)
           VALUES (1, 2, 'revenue', '2024', 300000000, 'EUR', 'wikidata')`);
  db.exec(`INSERT INTO source (figure_id, position, url, checked_on, establishes)
           VALUES (1, 1, 'https://example.org/rapport', '2026-12-06', '["fact"]')`);
  assert.throws(
    () =>
      db.exec(`INSERT INTO source (edge_id, figure_id, position, url, checked_on, establishes)
               VALUES (7, 1, 2, 'https://example.org/b', '2026-12-06', '["fact"]')`),
    /CHECK/,
    "a source is the source of one fact",
  );
  assert.throws(
    () =>
      db.exec(`INSERT INTO figure (entity_id, measure, period, amount, origin, status)
               VALUES (2, 'revenue', '2023', 1, 'wikidata', 'rejected')`),
    /CHECK/,
    "a rejection is dated",
  );
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  db.close();
});

test("a database of schema 5 keeps its rows and gains an empty table of places", () => {
  const db = new DatabaseSync(":memory:");
  migrate(db, MIGRATIONS.slice(0, 5));
  db.exec(
    "INSERT INTO entity (id, qid, kind, label) VALUES (1, 'Q1', 'person', 'Personne')",
  );
  migrate(db);
  assert.equal(db.prepare("SELECT count(*) AS n FROM entity").get().n, 1);
  assert.equal(db.prepare("SELECT count(*) AS n FROM place").get().n, 0);
  db.exec("INSERT INTO place (entity_id, x, y) VALUES (1, 10.5, -3)");
  assert.throws(() =>
    db.exec("INSERT INTO place (entity_id, x, y) VALUES (2, 0, 0)"),
  );
  db.close();
});

test("a failing step leaves the database at the version before it", () => {
  const db = new DatabaseSync(":memory:");
  const steps = [
    "CREATE TABLE a (x INTEGER)",
    "CREATE TABLE b (x INTEGER); INSERT INTO a VALUES (1); NOT SQL",
  ];
  assert.throws(() => migrate(db, steps));
  assert.equal(schemaVersion(db), 1);
  assert.equal(db.prepare("SELECT count(*) AS n FROM a").get().n, 0);
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name = 'b'").get()
      .n,
    0,
  );
  db.close();
});

test("a step may rebuild a table others point at, keeping every row", () => {
  const db = new DatabaseSync(":memory:", {
    enableForeignKeyConstraints: true,
  });
  const steps = [
    `CREATE TABLE parent (id INTEGER PRIMARY KEY, nme TEXT);
     CREATE TABLE child (parent_id INTEGER REFERENCES parent (id));
     INSERT INTO parent VALUES (1, 'un');
     INSERT INTO child VALUES (1);`,
    `CREATE TABLE parent_new (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
     INSERT INTO parent_new (id, name) SELECT id, nme FROM parent;
     DROP TABLE parent;
     ALTER TABLE parent_new RENAME TO parent;`,
  ];
  assert.equal(migrate(db, steps), 2);
  assert.deepEqual(
    { ...db.prepare("SELECT id, name FROM parent").get() },
    { id: 1, name: "un" },
  );
  assert.equal(db.prepare("PRAGMA foreign_keys").get().foreign_keys, 1);
  assert.throws(() => db.exec("INSERT INTO child VALUES (2)"), /FOREIGN KEY/);
  db.close();
});

test("a step that breaks a foreign key is rolled back", () => {
  const db = new DatabaseSync(":memory:");
  const steps = [
    `CREATE TABLE parent (id INTEGER PRIMARY KEY);
     CREATE TABLE child (parent_id INTEGER REFERENCES parent (id));
     INSERT INTO parent VALUES (1);
     INSERT INTO child VALUES (1);`,
    "DELETE FROM parent",
  ];
  assert.throws(() => migrate(db, steps), /broken foreign key/);
  assert.equal(schemaVersion(db), 1);
  assert.equal(db.prepare("SELECT count(*) AS n FROM parent").get().n, 1);
  db.close();
});

test("a step may be a function given the database", () => {
  const db = new DatabaseSync(":memory:");
  const steps = [(d) => d.exec("CREATE TABLE a (x INTEGER)")];
  assert.equal(migrate(db, steps), 1);
  assert.equal(migrate(db, steps), 1);
  db.close();
});

test("a database's images are in images/ next to it", () => {
  const file = path.join(dir, "base.sqlite");
  assert.equal(imagesDirOf(file), path.join(dir, "images"));
});

test("a database of the two image kinds keeps its images", () => {
  const db = new DatabaseSync(":memory:");
  migrate(db, MIGRATIONS.slice(0, 3));
  db.exec(`
    INSERT INTO entity (id, qid, kind, label) VALUES (1, 'Q1', 'media', 'Journal');
    INSERT INTO image (id, entity_id, kind, file, commons_url, license, author, retrieved_on)
      VALUES (5, 1, 'logo', 'Q1-logo-0123456789ab.png', 'https://commons.wikimedia.org/wiki/File:L.svg',
              'Public domain', NULL, '2026-12-02');
  `);
  migrate(db);
  assert.deepEqual(
    { ...db.prepare("SELECT id, kind, file, license FROM image").get() },
    {
      id: 5,
      kind: "logo",
      file: "Q1-logo-0123456789ab.png",
      license: "Public domain",
    },
  );
  db.prepare(
    `INSERT INTO image (entity_id, kind, file, commons_url, retrieved_on)
     VALUES (1, 'article', 'Q1-article-0123456789ab.jpg', 'https://commons.wikimedia.org/', '2026-12-06')`,
  ).run();
  db.close();
});
