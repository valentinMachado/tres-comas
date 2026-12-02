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
  dir = await mkdtemp(path.join(tmpdir(), "ruissellement-db-"));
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
    "fortune",
    "fortune_estimate",
    "image",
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
    `INSERT INTO edge (from_id, to_id, kind, status, origin, source_url, checked_on)
     VALUES (?, ?, 'owns', ?, 'curation', ?, ?)`,
  );
  assert.throws(
    () => edge.run(owner, held, "confirmed", null, "2026-12-02"),
    /CHECK/,
    "a confirmed edge needs a source",
  );
  assert.throws(
    () => edge.run(owner, held, "confirmed", "https://example.org", "2026"),
    /CHECK/,
    "checked_on is a full day",
  );
  assert.throws(
    () => edge.run(owner, 9999, "candidate", null, null),
    /FOREIGN KEY/,
    "foreign keys are enforced",
  );
  edge.run(owner, held, "candidate", null, null);
  assert.throws(
    () => edge.run(owner, held, "rejected", null, null),
    /UNIQUE/,
    "one edge per from, to and kind",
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
