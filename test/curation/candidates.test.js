import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { openDatabase } from "../../src/db/database.js";
import {
  candidatesReport,
  listCandidates,
  listFigureCandidates,
  wikidataUrl,
} from "../../src/curation/candidates.js";

const DAY = "2026-12-02";
const CLI = fileURLToPath(
  new URL("../../src/curation/cli.js", import.meta.url),
);
const run = promisify(execFile);

let root;
before(async () => {
  root = await mkdtemp(path.join(tmpdir(), "tres-comas-candidates-"));
});
after(async () => {
  await rm(root, { recursive: true, force: true });
});

const EMPTY = {
  fortunes: [],
  entities: [],
  edges: [],
  estimates: [],
  figures: [],
};

/**
 * Two fortunes: Fortune holds a group with a paper Autre also has a share of;
 * Autre holds a club. A pair of companies leads to neither; a rejected edge
 * leads nowhere.
 *
 * @param {string} [file]
 */
function crawled(file = ":memory:") {
  const db = openDatabase(file);
  db.exec(`
    INSERT INTO entity (id, qid, kind, label, description, category) VALUES
      (1, 'Q1', 'person', 'Fortune', 'homme d''affaires', NULL),
      (2, 'Q2', 'company', 'Groupe', NULL, NULL),
      (3, 'Q3', 'media', 'Le Journal', 'quotidien', 'media'),
      (4, 'Q4', 'person', 'Enfant', NULL, NULL),
      (10, 'Q10', 'person', 'Autre', NULL, NULL),
      (11, 'Q11', 'club', 'Le Club', NULL, NULL),
      (12, 'Q12', 'company', 'Seule', NULL, NULL),
      (13, 'Q13', 'company', 'Filiale', NULL, NULL),
      (14, 'Q14', 'company', 'Rejetée', NULL, NULL);
    INSERT INTO fortune (entity_id, label) VALUES
      (1, 'Famille Fortune'),
      (10, 'Autre');
    INSERT INTO edge (from_id, to_id, kind, share_pct, start_on, origin, wikidata_statement) VALUES
      (1, 2, 'owns', NULL, NULL, 'wikidata', 'Q1$a'),
      (2, 3, 'owns', 60, '2014', 'wikidata', 'Q3$b'),
      (1, 4, 'parent_of', NULL, NULL, 'wikidata', 'Q1$c'),
      (10, 3, 'owns', 20, NULL, 'wikidata', 'Q3$d'),
      (10, 11, 'owns', NULL, NULL, 'wikidata', 'Q11$e'),
      (12, 13, 'owns', NULL, NULL, 'wikidata', NULL);
    INSERT INTO edge (from_id, to_id, kind, status, origin, checked_on) VALUES
      (14, 2, 'owns', 'rejected', 'wikidata', '${DAY}');
  `);
  return db;
}

const pairs = (candidates) =>
  candidates.map((c) => `${c.from} ${c.kind} ${c.to} [${c.fortunes}]`);

test("each candidate carries the fortunes it leads up to", () => {
  const db = crawled();
  assert.deepEqual(pairs(listCandidates(db, EMPTY)), [
    "Q10 owns Q11 [Q10]",
    "Q10 owns Q3 [Q10,Q1]",
    "Q1 owns Q2 [Q1]",
    "Q2 owns Q3 [Q1,Q10]",
    "Q12 owns Q13 []",
    "Q1 parent_of Q4 [Q1]",
  ]);
  db.close();
});

test("an edge to a patent is never a candidate", () => {
  const db = crawled();
  db.exec(`
    INSERT INTO entity (id, qid, kind, label) VALUES (20, 'Q20', 'patent', 'Brevet');
    INSERT INTO edge (from_id, to_id, kind, origin) VALUES (2, 20, 'owns', 'wikidata');
  `);
  assert.equal(
    listCandidates(db, EMPTY).some((c) => c.to === "Q20"),
    false,
  );
  assert.equal(
    candidatesReport(db, EMPTY).fortunes.find((f) => f.ref === "Q1").candidates,
    4,
  );
  db.close();
});

test("a fortune keeps its own candidates, and the decided ones go", () => {
  const db = crawled();
  const curation = {
    ...EMPTY,
    edges: [
      {
        from: "Q1",
        to: "Q4",
        kind: "parent_of",
        status: "rejected",
        checked_on: DAY,
      },
    ],
  };
  assert.deepEqual(pairs(listCandidates(db, curation, { fortune: "Q1" })), [
    "Q10 owns Q3 [Q10,Q1]",
    "Q1 owns Q2 [Q1]",
    "Q2 owns Q3 [Q1,Q10]",
  ]);
  assert.throws(
    () => listCandidates(db, curation, { fortune: "Q2" }),
    /Q2 is not a fortune/,
  );
  db.close();
});

test("the report says what Wikidata says, and counts by fortune", () => {
  const db = crawled();
  const report = candidatesReport(db, EMPTY, { fortune: "Q10" });
  assert.equal(report.fortune, "Q10");
  assert.deepEqual(report.fortunes, [
    { ref: "Q10", label: "Autre", candidates: 3, figures: 0 },
    { ref: "Q1", label: "Famille Fortune", candidates: 4, figures: 0 },
  ]);
  assert.equal(report.unattached, 1);
  assert.deepEqual(report.candidates[0], {
    from: "Q10",
    to: "Q11",
    kind: "owns",
    says: "Autre — possède → Le Club",
    ends: {
      from: {
        label: "Autre",
        kind: "person",
        description: null,
        category: null,
      },
      to: { label: "Le Club", kind: "club", description: null, category: null },
    },
    wikidata: {
      share_pct: null,
      start_on: null,
      end_on: null,
      url: "https://www.wikidata.org/wiki/Q11",
    },
    suggested_category: "sport",
    fortunes: ["Q10"],
  });
  // Le Journal already has its category: none suggested.
  assert.equal(report.candidates[1].suggested_category, null);
  assert.equal(report.candidates[1].wikidata.share_pct, 20);
  db.close();
});

test("a figure is a candidate until decided, with the fortunes of its entity", () => {
  const db = crawled();
  db.exec(`
    INSERT INTO figure (entity_id, measure, period, amount, currency, origin,
                        wikidata_statement, reference_url) VALUES
      (3, 'employees', '2024', 900, NULL, 'wikidata', 'Q3$e', NULL),
      (3, 'revenue', '2024', 310000000, 'EUR', 'wikidata', 'Q3$r', 'https://example.org/rapport.pdf'),
      (11, 'revenue', '2024-06-30', 2.5e8, 'EUR', 'wikidata', 'Q11$r', NULL),
      (12, 'revenue', '2023', 1e6, 'EUR', 'wikidata', 'Q12$r', NULL);
  `);
  const decided = {
    ...EMPTY,
    figures: [
      {
        entity: "Q12",
        measure: "revenue",
        period: "2023",
        status: "rejected",
        checked_on: DAY,
      },
    ],
  };
  assert.deepEqual(
    listFigureCandidates(db, decided).map(
      (f) => `${f.entity} ${f.measure} [${f.fortunes}]`,
    ),
    ["Q11 revenue [Q10]", "Q3 revenue [Q10,Q1]", "Q3 employees [Q10,Q1]"],
  );

  const report = candidatesReport(db, decided, { fortune: "Q1" });
  assert.deepEqual(
    report.fortunes.map((f) => f.figures),
    [3, 2],
  );
  assert.deepEqual(report.figures[0], {
    entity: "Q3",
    measure: "revenue",
    period: "2024",
    says: "Le Journal — Chiffre d'affaires (2024) : 310\u202fM€",
    about: {
      label: "Le Journal",
      kind: "media",
      description: "quotidien",
      category: "media",
    },
    wikidata: {
      amount: 310000000,
      currency: "EUR",
      url: "https://www.wikidata.org/wiki/Q3",
      reference_url: "https://example.org/rapport.pdf",
    },
    fortunes: ["Q10", "Q1"],
  });
  assert.equal(report.figures.length, 2);
  db.close();
});

test("wikidataUrl names the item a statement belongs to", () => {
  assert.equal(wikidataUrl("Q3$5A1B-22"), "https://www.wikidata.org/wiki/Q3");
  assert.equal(wikidataUrl(null), null);
});

test("review --json prints the report and writes nothing", async () => {
  const file = path.join(root, "cli.sqlite");
  crawled(file).close();
  const env = { ...process.env, DATABASE: file };
  const { stdout } = await run(
    process.execPath,
    [CLI, "--json", "--fortune", "Q10"],
    { env },
  );
  const report = JSON.parse(stdout);
  assert.deepEqual(
    report.candidates.map((c) => c.to),
    ["Q11", "Q3", "Q3"],
  );

  const db = openDatabase(file, { readOnly: true });
  assert.equal(
    db
      .prepare("SELECT count(*) AS n FROM edge WHERE status = 'candidate'")
      .get().n,
    6,
  );
  db.close();

  await assert.rejects(
    run(process.execPath, [CLI, "--json", "--fortune", "Q404"], { env }),
    /Q404 is not a fortune/,
  );
});
