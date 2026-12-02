import { test } from "node:test";
import assert from "node:assert/strict";
import { openDatabase } from "../../src/db/database.js";
import {
  KIN_DEPTH,
  OWNS_DEPTH,
  collectEdges,
  discover,
  runCrawl,
  seedsOf,
} from "../../src/crawl/crawl.js";
import { entity, fakeWikidata, statement } from "../helpers/wikidata.js";

const SOURCE = "https://www.example.org/article";
const DAY = "2026-12-02";

/**
 * A small world: Q1 holds Q2 (owner of), which holds Q3 (Q3 says owned by
 * Q2), which holds Q4 (parent organization), which holds Q5; Q1 has a child
 * Q6, married to Q7; Q8 owns Q1; Q9 was sold by Q2.
 */
function world() {
  return [
    entity("Q1", "Fortune", {
      P31: [statement("Q5")],
      P1830: [statement("Q2", { id: "Q1$owns2" })],
      P40: [statement("Q6")],
      P127: [statement("Q8")],
    }),
    entity("Q2", "Holding"),
    entity("Q3", "Le Journal", {
      P31: [statement("Q11032")],
      P127: [statement("Q2", { share: 0.6, start: "2010-01-01" })],
    }),
    entity("Q4", "Marque", { P749: [statement("Q3")] }),
    entity("Q5", "Trop loin", { P127: [statement("Q4")] }),
    entity("Q6", "Enfant", { P26: [statement("Q7")] }),
    entity("Q7", "Conjoint"),
    entity("Q8", "Actionnaire"),
    entity("Q9", "Vendu", {
      P127: [statement("Q2", { end: "2015-01-01" })],
    }),
  ];
}

function curation(overrides = {}) {
  return {
    fortunes: [
      {
        entity: "Q1",
        label: "Famille Fortune",
        source_url: SOURCE,
        checked_on: DAY,
      },
    ],
    entities: [],
    edges: [],
    estimates: [],
    ...overrides,
  };
}

const qids = (db) =>
  db
    .prepare("SELECT qid FROM entity ORDER BY qid")
    .all()
    .map((row) => row.qid);

const edges = (db) =>
  db
    .prepare(
      `SELECT f.qid || ' ' || e.kind || ' ' || t.qid AS edge, e.status
       FROM edge e JOIN entity f ON f.id = e.from_id JOIN entity t ON t.id = e.to_id
       ORDER BY edge`,
    )
    .all()
    .map((row) => `${row.edge} (${row.status})`);

test("a fortune seeds the full depth, any other named QID none", () => {
  const seeds = seedsOf(
    curation({
      entities: [
        { ref: "Q20", category: "media" },
        { ref: "famille-x", kind: "family", label: "X" },
      ],
      edges: [
        {
          from: "Q1",
          to: "Q21",
          kind: "owns",
          status: "rejected",
          checked_on: DAY,
        },
      ],
    }),
  );
  assert.deepEqual(seeds, [
    { qid: "Q1", owns: OWNS_DEPTH, kin: KIN_DEPTH },
    { qid: "Q20", owns: 0, kin: 0 },
    { qid: "Q21", owns: 0, kin: 0 },
  ]);
});

test("discover walks down ownership and to relatives, within their depths", async () => {
  const db = openDatabase(":memory:");
  const wikidata = fakeWikidata(world());
  await discover(db, wikidata, curation());
  assert.deepEqual(qids(db), ["Q1", "Q2", "Q3", "Q4", "Q6"]);
  const fortune = db.prepare("SELECT * FROM entity WHERE qid = 'Q3'").get();
  assert.equal(fortune.kind, "media");
  assert.equal(fortune.label, "Le Journal");
  assert.equal(fortune.category, null, "the crawl never sets a category");
  const checkpoint = db.prepare("SELECT cursor FROM crawl_checkpoint").get();
  assert.equal(checkpoint.cursor, null, "a finished walk leaves no cursor");
  db.close();
});

test("an edge is written once both ends are known, as a candidate", async () => {
  const db = openDatabase(":memory:");
  const wikidata = fakeWikidata(world());
  await discover(db, wikidata, curation());
  await collectEdges(db, wikidata);
  assert.deepEqual(edges(db), [
    "Q1 owns Q2 (candidate)",
    "Q1 parent_of Q6 (candidate)",
    "Q2 owns Q3 (candidate)",
    "Q3 owns Q4 (candidate)",
  ]);
  const share = db
    .prepare(
      "SELECT share_pct, start_on, origin FROM edge WHERE share_pct IS NOT NULL",
    )
    .get();
  assert.deepEqual(
    { ...share },
    { share_pct: 60, start_on: "2010-01-01", origin: "wikidata" },
  );
  db.close();
});

test("an interrupted walk resumes from its checkpoint", async () => {
  const db = openDatabase(":memory:");
  const wikidata = fakeWikidata(world());
  wikidata.failAfter = 1;
  await assert.rejects(discover(db, wikidata, curation()), /network down/);
  assert.deepEqual(qids(db), ["Q1"], "the first batch was kept");
  const cursor = JSON.parse(
    db
      .prepare("SELECT cursor FROM crawl_checkpoint WHERE step = 'discover'")
      .get().cursor,
  );
  assert.deepEqual(cursor.queue.map((seed) => seed.qid).sort(), ["Q2", "Q6"]);

  wikidata.failAfter = Infinity;
  wikidata.asked.length = 0;
  await discover(db, wikidata, curation());
  assert.equal(wikidata.asked.includes("Q1"), false, "Q1 is not fetched again");
  assert.deepEqual(qids(db), ["Q1", "Q2", "Q3", "Q4", "Q6"]);
  db.close();
});

test("a decided edge is never changed by the crawl, nor proposed again", async () => {
  const db = openDatabase(":memory:");
  const wikidata = fakeWikidata(world());
  const decided = curation({
    edges: [
      {
        from: "Q2",
        to: "Q3",
        kind: "owns",
        status: "rejected",
        checked_on: DAY,
      },
      {
        from: "Q1",
        to: "Q2",
        kind: "owns",
        status: "confirmed",
        controls: true,
        share_pct: 100,
        source_url: SOURCE,
        checked_on: DAY,
      },
    ],
  });
  await runCrawl(db, wikidata, decided);
  await runCrawl(db, wikidata, decided);
  assert.deepEqual(edges(db), [
    "Q1 owns Q2 (confirmed)",
    "Q1 parent_of Q6 (candidate)",
    "Q2 owns Q3 (rejected)",
    "Q3 owns Q4 (candidate)",
  ]);
  const confirmed = db
    .prepare("SELECT * FROM edge WHERE status = 'confirmed'")
    .get();
  assert.equal(confirmed.share_pct, 100);
  assert.equal(confirmed.controls, 1);
  assert.equal(db.prepare("SELECT count(*) AS n FROM fortune").get().n, 1);
  db.close();
});

test("an identity corrected by hand survives the fetch", async () => {
  const db = openDatabase(":memory:");
  const wikidata = fakeWikidata(world());
  const corrected = curation({
    entities: [{ ref: "Q3", label: "Le Journal du soir", category: "media" }],
  });
  await discover(db, wikidata, corrected);
  const row = db.prepare("SELECT label FROM entity WHERE qid = 'Q3'").get();
  assert.equal(row.label, "Le Journal du soir");
  db.close();
});

test("an invalid curation stops the crawl before any request", async () => {
  const db = openDatabase(":memory:");
  const wikidata = fakeWikidata(world());
  const broken = curation({ edges: [{ from: "Q1", to: "Q2", kind: "owns" }] });
  await assert.rejects(runCrawl(db, wikidata, broken), /status: missing/);
  assert.deepEqual(wikidata.asked, []);
  db.close();
});
