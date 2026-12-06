import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { openDatabase } from "../../src/db/database.js";
import { readCuration, writeCurationFile } from "../../src/curation/files.js";
import { review } from "../../src/curation/review.js";

const SOURCE = "https://www.example.org/article";
const REPORT = "https://www.example.org/report";
const DAY = "2026-12-02";

let root;
let count = 0;
before(async () => {
  root = await mkdtemp(path.join(tmpdir(), "tres-comas-review-"));
});
after(async () => {
  await rm(root, { recursive: true, force: true });
});

/** A crawled database, and a curation folder naming its fortune. */
async function setUp() {
  const dir = path.join(root, `curation-${++count}`);
  await mkdir(dir);
  await writeCurationFile(dir, "fortunes", [
    {
      entity: "Q1",
      label: "Famille Fortune",
      sources: [{ url: SOURCE, checked_on: DAY, establishes: ["fact"] }],
    },
  ]);
  const db = openDatabase(":memory:");
  db.exec(`
    INSERT INTO entity (id, qid, kind, label) VALUES
      (1, 'Q1', 'person', 'Fortune'), (2, 'Q2', 'company', 'Holding'),
      (3, 'Q3', 'media', 'Le Journal'), (4, 'Q4', 'person', 'Enfant');
    INSERT INTO edge (from_id, to_id, kind, share_pct, origin, wikidata_statement) VALUES
      (2, 3, 'owns', 60, 'wikidata', 'Q3$b'), (1, 2, 'owns', NULL, 'wikidata', 'Q1$a'),
      (1, 4, 'parent_of', NULL, 'wikidata', 'Q1$c');
  `);
  return { dir, db };
}

/** Review input answering from a script; past its end, the input closes. */
function scripted(answers) {
  const questions = [];
  const printed = [];
  return {
    questions,
    printed,
    io: {
      ask: async (question) => {
        questions.push(question);
        if (answers.length === 0) throw new Error("closed");
        return answers.shift();
      },
      print: (line) => printed.push(line),
      today: () => DAY,
    },
  };
}

test("each answer lands in curation/, and the import follows", async () => {
  const { dir, db } = await setUp();
  const { io, printed, questions } = scripted([
    // Fortune owns Holding: confirmed, after a refused Wikidata source; the
    // first source for the holding and control, a second for the share.
    "o",
    "o",
    "100",
    "-",
    "https://www.wikidata.org/wiki/Q2",
    SOURCE,
    "fact, controls",
    REPORT,
    "",
    "",
    // Holding owns Le Journal: confirmed, share kept, category suggested.
    "O",
    "n",
    "",
    "",
    SOURCE,
    "",
    // Fortune parent of Enfant: rejected.
    "n",
  ]);
  const tally = await review(db, dir, io);
  assert.deepEqual(tally, {
    confirmed: 2,
    rejected: 1,
    left: 0,
    figures: { confirmed: 0, rejected: 0, left: 0 },
  });
  assert.match(printed[2], /\[1\/3\] Fortune — possède → Holding/);

  const curation = await readCuration(dir);
  assert.deepEqual(curation.edges, [
    {
      from: "Q1",
      to: "Q2",
      kind: "owns",
      status: "confirmed",
      controls: true,
      share_pct: 100,
      sources: [
        { url: SOURCE, checked_on: DAY, establishes: ["fact", "controls"] },
        { url: REPORT, checked_on: DAY, establishes: ["share_pct"] },
      ],
    },
    {
      from: "Q2",
      to: "Q3",
      kind: "owns",
      status: "confirmed",
      controls: false,
      sources: [{ url: SOURCE, checked_on: DAY, establishes: ["fact"] }],
    },
    {
      from: "Q1",
      to: "Q4",
      kind: "parent_of",
      status: "rejected",
      checked_on: DAY,
    },
  ]);
  assert.ok(
    questions.includes("Source de share_pct (URL) : "),
    "a value no source establishes yet is asked for",
  );
  assert.deepEqual(curation.entities, [
    { ref: "Q2", category: null },
    { ref: "Q3", category: "media" },
  ]);

  const statuses = db
    .prepare(
      "SELECT from_id || '-' || to_id AS e, status, share_pct FROM edge ORDER BY e",
    )
    .all()
    .map((row) => `${row.e} ${row.status} ${row.share_pct}`);
  assert.deepEqual(statuses, [
    "1-2 confirmed 100",
    "1-4 rejected null",
    "2-3 confirmed 60",
  ]);
  assert.equal(
    db.prepare("SELECT category FROM entity WHERE id = 3").get().category,
    "media",
  );
  db.close();
});

test("quitting keeps what was decided, and the next review skips it", async () => {
  const { dir, db } = await setUp();
  const first = scripted(["n", "p", "q"]);
  assert.deepEqual(await review(db, dir, first.io), {
    confirmed: 0,
    rejected: 1,
    left: 2,
    figures: { confirmed: 0, rejected: 0, left: 0 },
  });
  assert.equal((await readCuration(dir)).edges.length, 1);

  // The input closes mid-confirmation: nothing half-written.
  const second = scripted(["o"]);
  assert.deepEqual(await review(db, dir, second.io), {
    confirmed: 0,
    rejected: 0,
    left: 2,
    figures: { confirmed: 0, rejected: 0, left: 0 },
  });
  assert.match(second.printed[0], /^2 arête/);
  assert.equal((await readCuration(dir)).edges.length, 1);
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM edge WHERE status = 'rejected'").get()
      .n,
    1,
  );
  db.close();
});

test("with a fortune, the review asks only what leads up to it", async () => {
  const { dir, db } = await setUp();
  db.exec(`
    INSERT INTO fortune (entity_id, label) VALUES (1, 'Famille Fortune');
    INSERT INTO entity (id, qid, kind, label) VALUES
      (5, 'Q5', 'company', 'Ailleurs'), (6, 'Q6', 'company', 'Filiale');
    INSERT INTO edge (from_id, to_id, kind, origin) VALUES (5, 6, 'owns', 'wikidata');
  `);
  const { io, printed } = scripted(["n", "n", "n"]);
  assert.deepEqual(await review(db, dir, io, { fortune: "Q1" }), {
    confirmed: 0,
    rejected: 3,
    left: 0,
    figures: { confirmed: 0, rejected: 0, left: 0 },
  });
  assert.match(printed[0], /^3 arête/);
  assert.equal(
    db.prepare("SELECT status FROM edge WHERE from_id = 5").get().status,
    "candidate",
  );
  db.close();
});

test("after the edges, each figure is confirmed with the amount read, or rejected", async () => {
  const { dir, db } = await setUp();
  db.exec(`
    INSERT INTO figure (entity_id, measure, period, amount, currency, origin,
                        wikidata_statement, reference_url) VALUES
      (3, 'revenue', '2024', 310000000, 'EUR', 'wikidata', 'Q3$r', '${REPORT}'),
      (3, 'employees', '2024', 900, NULL, 'wikidata', 'Q3$e', NULL),
      (2, 'net_income', '2024', -5000000, 'EUR', 'wikidata', 'Q2$n', NULL);
  `);
  const { io, printed } = scripted([
    // The three edges, passed.
    "p",
    "p",
    "p",
    // Holding's net income: rejected.
    "n",
    // Le Journal's revenue: the page says 305 M€, a bad amount refused first.
    "o",
    "beaucoup",
    "305 000 000",
    "",
    REPORT,
    "",
    // Le Journal's staff: passed.
    "p",
  ]);
  const tally = await review(db, dir, io);
  assert.deepEqual(tally.figures, { confirmed: 1, rejected: 1, left: 1 });
  assert.ok(printed.includes("3 chiffre(s) candidat(s) à revoir."));
  assert.ok(
    printed.some((line) =>
      line.startsWith(
        "[2/3] Le Journal — Chiffre d'affaires (2024) : 310\u202fM€\n    Q3 · cité par Wikidata : https://www.example.org/report",
      ),
    ),
  );
  assert.deepEqual((await readCuration(dir)).figures, [
    {
      entity: "Q2",
      measure: "net_income",
      period: "2024",
      status: "rejected",
      checked_on: DAY,
    },
    {
      entity: "Q3",
      measure: "revenue",
      period: "2024",
      status: "confirmed",
      amount: 305000000,
      currency: "EUR",
      sources: [{ url: REPORT, checked_on: DAY, establishes: ["fact"] }],
    },
  ]);
  assert.equal(
    db.prepare("SELECT amount FROM figure WHERE status = 'confirmed'").get()
      .amount,
    305000000,
  );
  db.close();
});
