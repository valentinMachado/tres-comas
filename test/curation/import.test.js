import { test } from "node:test";
import assert from "node:assert/strict";
import { openDatabase } from "../../src/db/database.js";
import { importCuration, withOverride } from "../../src/curation/import.js";
import { SHOWABLE_EDGE_SQL } from "../../src/db/showable.js";

const SOURCE = "https://www.example.org/article";
const DAY = "2026-12-02";

/** A database as a crawl leaves it: four entities and two candidate edges. */
function crawled() {
  const db = openDatabase(":memory:");
  db.exec(`
    INSERT INTO entity (id, qid, kind, label) VALUES
      (1, 'Q1', 'person', 'Fortune'), (2, 'Q2', 'company', 'Holding'),
      (3, 'Q3', 'media', 'Le Journal'), (4, 'Q4', 'person', 'Conjoint');
    INSERT INTO edge (from_id, to_id, kind, share_pct, origin, wikidata_statement) VALUES
      (1, 2, 'owns', 60, 'wikidata', 'Q1$a'), (2, 3, 'owns', NULL, 'wikidata', 'Q3$b'),
      (1, 4, 'spouse_of', NULL, 'wikidata', 'Q1$c');
  `);
  return db;
}

function curation(overrides = {}) {
  return {
    fortunes: [
      {
        entity: "Q1",
        label: "Famille Fortune",
        sources: [{ url: SOURCE, checked_on: DAY, establishes: ["fact"] }],
      },
    ],
    entities: [],
    edges: [],
    estimates: [],
    ...overrides,
  };
}

const edgeRows = (db) =>
  db
    .prepare(
      `SELECT from_id, to_id, kind, status, origin, controls, share_pct,
              (SELECT count(*) FROM source WHERE edge_id = edge.id) AS sources
       FROM edge ORDER BY from_id, to_id`,
    )
    .all()
    .map((row) => ({ ...row }));

test("an override replaces only the fields it gives", () => {
  const identity = { qid: "Q1", kind: "company", label: "A", description: "d" };
  assert.deepEqual(
    withOverride(identity, { ref: "Q1", label: "B", category: "media" }),
    {
      qid: "Q1",
      kind: "company",
      label: "B",
      description: "d",
    },
  );
  assert.equal(withOverride(identity, undefined), identity);
});

test("decisions confirm and reject, keeping what Wikidata said otherwise", () => {
  const db = crawled();
  const counts = importCuration(
    db,
    curation({
      edges: [
        {
          from: "Q1",
          to: "Q2",
          kind: "owns",
          status: "confirmed",
          controls: true,
          sources: [
            { url: SOURCE, checked_on: DAY, establishes: ["fact"] },
            {
              url: "https://www.example.org/report",
              title: "Rapport annuel",
              published_on: "2026-03",
              checked_on: "2026-12-03",
              establishes: ["controls"],
            },
          ],
        },
        // Written the other way round: still the one spouse edge.
        {
          from: "Q4",
          to: "Q1",
          kind: "spouse_of",
          status: "rejected",
          checked_on: DAY,
        },
      ],
    }),
  );
  assert.deepEqual(counts, {
    fortunes: 1,
    confirmed: 1,
    rejected: 1,
    estimates: 0,
  });
  assert.deepEqual(edgeRows(db), [
    {
      from_id: 1,
      to_id: 2,
      kind: "owns",
      status: "confirmed",
      origin: "wikidata",
      controls: 1,
      share_pct: 60,
      sources: 2,
    },
    {
      from_id: 1,
      to_id: 4,
      kind: "spouse_of",
      status: "rejected",
      origin: "wikidata",
      controls: 0,
      share_pct: null,
      sources: 0,
    },
    {
      from_id: 2,
      to_id: 3,
      kind: "owns",
      status: "candidate",
      origin: "wikidata",
      controls: 0,
      share_pct: null,
      sources: 0,
    },
  ]);
  assert.deepEqual(
    db
      .prepare(
        "SELECT position, url, title, published_on, checked_on, establishes FROM source ORDER BY edge_id, position",
      )
      .all()
      .map((row) => ({ ...row }))
      .slice(-2),
    [
      {
        position: 1,
        url: SOURCE,
        title: null,
        published_on: null,
        checked_on: DAY,
        establishes: '["fact"]',
      },
      {
        position: 2,
        url: "https://www.example.org/report",
        title: "Rapport annuel",
        published_on: "2026-03",
        checked_on: "2026-12-03",
        establishes: '["controls"]',
      },
    ],
    "each source in its order, after the fortune's",
  );
  const showable = db
    .prepare(`SELECT count(*) AS n FROM edge WHERE ${SHOWABLE_EDGE_SQL}`)
    .get();
  assert.equal(showable.n, 1);
  db.close();
});

test("the database ends as the files say: a removed decision is undone", () => {
  const db = crawled();
  const handmade = {
    from: "famille-fortune",
    to: "Q1",
    kind: "member_of",
    status: "confirmed",
    sources: [{ url: SOURCE, checked_on: DAY, establishes: ["fact"] }],
  };
  const family = {
    ref: "famille-fortune",
    kind: "family",
    label: "Famille Fortune",
  };
  importCuration(
    db,
    curation({
      entities: [
        family,
        { ref: "Q3", category: "media", label: "Le Journal (Paris)" },
      ],
      edges: [
        {
          from: "Q2",
          to: "Q3",
          kind: "owns",
          status: "confirmed",
          share_pct: 51,
          sources: [
            {
              url: SOURCE,
              checked_on: DAY,
              establishes: ["fact", "share_pct"],
            },
          ],
        },
        handmade,
      ],
      estimates: [
        {
          fortune: "Q1",
          ranking: "challenges",
          year: 2026,
          amount_eur: 1000000000,
          sources: [
            {
              url: SOURCE,
              checked_on: DAY,
              establishes: ["fact", "amount_eur"],
            },
          ],
        },
        {
          fortune: "Q1",
          ranking: "forbes",
          year: 2026,
          amount_usd: 1200000000,
          rank: 900,
          sources: [
            {
              url: SOURCE,
              checked_on: DAY,
              establishes: ["fact", "amount_usd", "rank"],
            },
          ],
        },
      ],
    }),
  );
  const journal = db
    .prepare("SELECT label, category FROM entity WHERE qid = 'Q3'")
    .get();
  assert.deepEqual(
    { ...journal },
    { label: "Le Journal (Paris)", category: "media" },
  );
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM edge WHERE origin = 'curation'").get()
      .n,
    1,
  );
  assert.deepEqual(
    db
      .prepare(
        "SELECT ranking, amount_eur, amount_usd FROM fortune_estimate ORDER BY ranking",
      )
      .all()
      .map((row) => ({ ...row })),
    [
      { ranking: "challenges", amount_eur: 1000000000, amount_usd: null },
      { ranking: "forbes", amount_eur: null, amount_usd: 1200000000 },
    ],
  );

  importCuration(db, curation({ entities: [family], fortunes: [], edges: [] }));
  assert.equal(
    db.prepare("SELECT category FROM entity WHERE qid = 'Q3'").get().category,
    null,
  );
  assert.deepEqual(
    edgeRows(db).map((row) => `${row.from_id}-${row.to_id} ${row.status}`),
    ["1-2 candidate", "1-4 candidate", "2-3 candidate"],
    "the edge added by hand is gone, the others are candidates again",
  );
  assert.equal(db.prepare("SELECT count(*) AS n FROM fortune").get().n, 0);
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM fortune_estimate").get().n,
    0,
  );
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM source").get().n,
    0,
    "and every source with them",
  );
  db.close();
});

test("a QID the database lacks fails the whole import, unless defined by hand", () => {
  const db = crawled();
  const missing = curation({
    edges: [
      {
        from: "Q1",
        to: "Q2",
        kind: "owns",
        status: "rejected",
        checked_on: DAY,
      },
      {
        from: "Q1",
        to: "Q99",
        kind: "owns",
        status: "rejected",
        checked_on: DAY,
      },
    ],
  });
  assert.throws(
    () => importCuration(db, missing),
    /edges\.json\[1\]: Q99 is not in the database/,
  );
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM fortune").get().n,
    0,
    "nothing was written",
  );
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM edge WHERE status = 'rejected'").get()
      .n,
    0,
  );

  importCuration(db, {
    ...missing,
    entities: [{ ref: "Q99", kind: "brand", label: "Marque" }],
  });
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM edge WHERE status = 'rejected'").get()
      .n,
    2,
  );
  db.close();
});

test("an invalid curation is refused before anything is written", () => {
  const db = crawled();
  assert.throws(
    () => importCuration(db, curation({ fortunes: [{ entity: "Q1" }] })),
    /fortunes\.json\[0\]\.label: missing/,
  );
  db.close();
});
