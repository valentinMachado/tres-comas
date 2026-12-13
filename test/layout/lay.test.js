import { test } from "node:test";
import assert from "node:assert/strict";
import { layOut } from "../../src/layout/lay.js";
import { createMap } from "../../src/server/map.js";
import { quizDatabase } from "../helpers/quiz.js";

/** The test database with a fortune holding nothing: no line, no place. */
function database() {
  const db = quizDatabase();
  db.exec(`
    INSERT INTO entity (id, qid, kind, label) VALUES (30, 'Q30', 'person', 'Personne Seule');
    INSERT INTO fortune (entity_id, label, is_foreign) VALUES (30, 'Personne Seule', 0);
    INSERT INTO source (fortune_id, position, url, checked_on, establishes)
      VALUES (30, 1, 'https://example.org/ranking', '2026-11-01', '["fact"]');
  `);
  return db;
}

/** The places stored, by ref. */
function stored(db) {
  return new Map(
    db
      .prepare(
        "SELECT coalesce(qid, slug) AS ref, x, y FROM place JOIN entity ON entity.id = entity_id",
      )
      .all()
      .map(({ ref, x, y }) => [ref, { x, y }]),
  );
}

test("the layout stores a place for every node the map draws", () => {
  const db = database();
  const { placed, unplaced } = layOut(db);
  const places = stored(db);
  assert.equal(places.size, placed);
  assert.equal(unplaced, 1);
  assert.equal(places.has("Q30"), false);
  db.close();
});

test("the map sends the places stored, and none for a fortune with no line", () => {
  const db = database();
  layOut(db);
  const places = stored(db);
  const nodes = createMap(db).graph().nodes;
  for (const node of nodes.filter((n) => n.ref !== "Q30")) {
    assert.deepEqual({ x: node.x, y: node.y }, places.get(node.ref), node.ref);
  }
  const lone = nodes.find((n) => n.ref === "Q30");
  assert.deepEqual({ x: lone.x, y: lone.y }, { x: null, y: null });
  db.close();
});

test("a run replaces the places, with the hints' nudges", () => {
  const db = database();
  layOut(db);
  const before = stored(db).get("Q12");
  layOut(db, { nudges: [{ ref: "Q12", dx: 100, dy: 0 }] });
  const after = stored(db);
  assert.equal(Math.round(after.get("Q12").x - before.x), 100);
  assert.equal(after.get("Q12").y, before.y);
  db.close();
});
