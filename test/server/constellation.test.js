import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createConstellation } from "../../src/server/constellation.js";
import { quizDatabase } from "../helpers/quiz.js";

const db = quizDatabase();
db.exec(`
  INSERT INTO fortune_estimate (id, fortune_id, ranking, year, amount_eur, amount_usd, rank) VALUES
    (1, 1, 'challenges', 2025, 90000000000, NULL, 1),
    (2, 1, 'challenges', 2026, 100000000000, NULL, 1),
    (3, 1, 'forbes', 2026, NULL, 171000000000, 7),
    (4, 3, 'challenges', 2026, NULL, NULL, 23),
    (5, 3, 'forbes', 2026, NULL, 7300000000, 528);
  INSERT INTO source (estimate_id, position, url, checked_on, establishes) VALUES
    (1, 1, 'https://example.org/2025', '2025-07-01', '["fact","amount_eur","rank"]'),
    (2, 1, 'https://example.org/2026', '2026-07-01', '["fact","amount_eur"]'),
    (3, 1, 'https://example.org/forbes', '2026-03-10', '["fact","amount_usd","rank"]'),
    (4, 1, 'https://example.org/fiche', '2026-07-06', '["fact","rank"]'),
    (5, 1, 'https://example.org/forbes', '2026-03-10', '["fact","amount_usd","rank"]');
`);
const constellation = createConstellation(db);
after(() => db.close());

/** The edges of a fortune's constellation, as `from>to` strings, sorted. */
const edgesOf = (ref) =>
  constellation
    .fortune(ref)
    .edges.map((e) => `${e.from}>${e.to}`)
    .sort();

/** The refs of a fortune's nodes, sorted. */
const nodesOf = (ref) =>
  constellation
    .fortune(ref)
    .nodes.map((n) => n.ref)
    .sort();

test("the overview is every fortune, in the order of their labels", () => {
  const { nodes } = constellation.overview();
  assert.deepEqual(
    nodes.map((n) => n.ref),
    ["Q2", "Q5", "Q4", "Q3", "Q1"],
  );
  for (const node of nodes) {
    assert.equal(typeof node.fortune.label, "string");
    assert.equal(node.fortune.sources.length, 1);
  }
});

test("a fortune counts the possessions its constellation shows, minority shares included", () => {
  const counts = Object.fromEntries(
    constellation.overview().nodes.map((n) => [n.ref, n.fortune.possessions]),
  );
  assert.deepEqual(counts, { Q1: 3, Q2: 1, Q3: 2, Q4: 3, Q5: 1 });
});

test("a fortune carries its latest estimate, with its sources, and only what they establish", () => {
  const byRef = new Map(
    constellation.overview().nodes.map((n) => [n.ref, n.fortune]),
  );
  assert.deepEqual(byRef.get("Q1").estimate, {
    ranking: "challenges",
    year: 2026,
    amount_eur: 100000000000,
    amount_usd: null,
    rank: null,
    sources: [
      {
        url: "https://example.org/2026",
        title: null,
        published_on: null,
        checked_on: "2026-07-01",
        establishes: ["fact", "amount_eur"],
      },
    ],
  });
  assert.equal(byRef.get("Q2").estimate, null);
  assert.equal(byRef.get("Q5").foreign, true);
});

test("a ranking that gives only a rank does not hide another's amount in dollars", () => {
  const q3 = constellation.overview().nodes.find((n) => n.ref === "Q3")
    .fortune.estimate;
  assert.equal(q3.ranking, "forbes");
  assert.equal(q3.amount_eur, null);
  assert.equal(q3.amount_usd, 7300000000);
});

test("a fortune's constellation goes down through its holdings and to its relatives", () => {
  assert.deepEqual(nodesOf("Q1"), ["Q1", "Q10", "Q11", "Q18", "Q21"]);
  assert.deepEqual(edgesOf("Q1"), ["Q10>Q11", "Q10>Q21", "Q1>Q10", "Q1>Q18"]);
  assert.equal(constellation.fortune("Q1").fortune, "Q1");
  assert.equal(constellation.fortune("Q1").nodes[0].ref, "Q1");
});

test("a candidate or an ended edge never leaves the server", () => {
  assert.ok(!nodesOf("Q1").includes("Q17"), "candidate");
  assert.ok(!edgesOf("Q1").includes("Q2>Q21"), "candidate to a fortune");
  assert.ok(!nodesOf("Q3").includes("Q19"), "ended");
  for (const ref of ["Q1", "Q2", "Q3", "Q4", "Q5"]) {
    for (const edge of constellation.fortune(ref).edges) {
      assert.ok(edge.sources.some((s) => s.establishes.includes("fact")));
      for (const source of edge.sources) {
        assert.match(source.url, /^https:/);
        assert.match(source.checked_on, /^\d{4}-\d{2}-\d{2}$/);
      }
    }
  }
});

test("a possession shared with another fortune links the two, with its share", () => {
  assert.deepEqual(nodesOf("Q4"), ["Q13", "Q14", "Q16", "Q3", "Q4", "Q5"]);
  assert.deepEqual(edgesOf("Q4"), [
    "Q3>Q16",
    "Q4>Q13",
    "Q4>Q14",
    "Q4>Q16",
    "Q5>Q14",
  ]);
  const minority = constellation
    .fortune("Q4")
    .edges.find((e) => e.from === "Q5");
  assert.deepEqual(minority, {
    from: "Q5",
    to: "Q14",
    kind: "owns",
    share_pct: 49,
    controls: false,
    start_on: null,
    sources: [
      {
        url: "https://example.org/article",
        title: null,
        published_on: null,
        checked_on: "2026-12-01",
        establishes: ["fact", "share_pct"],
      },
    ],
  });
  assert.ok(nodesOf("Q5").includes("Q4"), "and the other way round");
});

test("a node comes in full: unmasked description, category, servable image", () => {
  const nodes = new Map(
    constellation.fortune("Q1").nodes.map((n) => [n.ref, n]),
  );
  const quotidien = nodes.get("Q11");
  assert.equal(quotidien.description, "quotidien économique de Holdingco");
  assert.equal(quotidien.category, "media");
  assert.equal(quotidien.fortune, null);
  assert.equal(quotidien.image.kind, "logo", "the picture has no licence");
  assert.equal(quotidien.image.license, "Public domain");
  assert.equal(nodes.get("Q10").category, "holding");
  assert.equal(nodes.get("Q1").fortune.label, "Personne Un et sa famille");
});

test("a reference naming no fortune has no constellation", () => {
  assert.equal(constellation.fortune("Q11"), null);
  assert.equal(constellation.fortune("Q999"), null);
});
