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
    figures: [],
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
    figures: { confirmed: 0, rejected: 0 },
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

test("figure decisions confirm with the amount read, reject, and undo when removed", () => {
  const db = crawled();
  db.exec(`
    INSERT INTO figure (entity_id, measure, period, amount, currency, origin, wikidata_statement)
    VALUES (3, 'revenue', '2024', 310000000, 'EUR', 'wikidata', 'Q3$r'),
           (3, 'employees', '2024', 900, NULL, 'wikidata', 'Q3$e');
  `);
  const read = { url: SOURCE, checked_on: DAY, establishes: ["fact"] };
  const decided = curation({
    figures: [
      {
        entity: "Q3",
        measure: "revenue",
        period: "2024",
        status: "confirmed",
        amount: 305_000_000,
        currency: "EUR",
        sources: [read],
      },
      {
        entity: "Q3",
        measure: "employees",
        period: "2024",
        status: "rejected",
        checked_on: DAY,
      },
      {
        entity: "Q3",
        measure: "circulation",
        period: "2025",
        status: "confirmed",
        amount: 250_000,
        sources: [read],
      },
      {
        entity: "Q3",
        measure: "equity",
        period: "2020",
        status: "rejected",
        checked_on: DAY,
      },
    ],
  });
  const rows = () =>
    db
      .prepare(
        `SELECT measure, period, amount, currency, status, origin,
                (SELECT count(*) FROM source WHERE figure_id = figure.id) AS sources
         FROM figure ORDER BY measure`,
      )
      .all()
      .map((row) => ({ ...row }));

  assert.deepEqual(importCuration(db, decided).figures, {
    confirmed: 2,
    rejected: 2,
  });
  assert.deepEqual(rows(), [
    {
      measure: "circulation",
      period: "2025",
      amount: 250000,
      currency: null,
      status: "confirmed",
      origin: "curation",
      sources: 1,
    },
    {
      measure: "employees",
      period: "2024",
      amount: 900,
      currency: null,
      status: "rejected",
      origin: "wikidata",
      sources: 0,
    },
    {
      measure: "revenue",
      period: "2024",
      amount: 305000000,
      currency: "EUR",
      status: "confirmed",
      origin: "wikidata",
      sources: 1,
    },
  ]);

  importCuration(db, curation());
  assert.deepEqual(
    rows().map((row) => `${row.measure} ${row.status}`),
    ["employees candidate", "revenue candidate"],
  );
  db.close();
});

test("a price is written on its ownership, and goes with its decision", () => {
  const db = crawled();
  const priced = curation({
    edges: [
      {
        from: "Q2",
        to: "Q3",
        kind: "owns",
        status: "confirmed",
        start_on: "2010",
        price_amount: 80_000_000,
        price_currency: "EUR",
        sources: [
          {
            url: SOURCE,
            checked_on: DAY,
            establishes: ["fact", "start_on", "price_amount"],
          },
        ],
      },
    ],
  });
  const price = () => ({
    ...db
      .prepare(
        "SELECT price_amount, price_currency FROM edge WHERE from_id = 2 AND to_id = 3",
      )
      .get(),
  });
  importCuration(db, priced);
  assert.deepEqual(price(), {
    price_amount: 80000000,
    price_currency: "EUR",
  });
  importCuration(db, curation());
  assert.deepEqual(price(), { price_amount: null, price_currency: null });
  db.close();
});
