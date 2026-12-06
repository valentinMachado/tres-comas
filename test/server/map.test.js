import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openDatabase } from "../../src/db/database.js";
import { createMap } from "../../src/server/map.js";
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
  INSERT INTO image (entity_id, kind, file, commons_url, license, author, retrieved_on) VALUES
    (11, 'article', 'Q11-article-0123456789ab.png', 'https://commons.wikimedia.org/wiki/File:D.svg',
     'CC0', NULL, '2026-12-06'),
    (14, 'article', 'Q14-article-0123456789ab.jpg', 'https://commons.wikimedia.org/wiki/File:E.jpg',
     'CC BY 4.0', 'Une photographe', '2026-12-06');
`);
const map = createMap(db);
const folder = mkdtempSync(path.join(tmpdir(), "tres-comas-map-"));
after(() => {
  db.close();
  rmSync(folder, { recursive: true, force: true });
});

/** The map's nodes by ref. */
const nodes = () => new Map(map.graph().nodes.map((n) => [n.ref, n]));

/** The map's edges, as `from>to` strings, sorted. */
const edges = () =>
  map
    .graph()
    .edges.map((e) => `${e.from}>${e.to}`)
    .sort();

test("the map holds every fortune first, in the order of their labels, then what they hold", () => {
  const { nodes: list } = map.graph();
  assert.deepEqual(
    list.slice(0, 5).map((n) => n.ref),
    ["Q2", "Q5", "Q4", "Q3", "Q1"],
  );
  assert.ok(list.slice(0, 5).every((n) => n.fortune));
  assert.ok(list.slice(5).every((n) => !n.fortune));
  assert.deepEqual(
    [...nodes().keys()].sort(),
    ["Q1", "Q10", "Q11", "Q12", "Q13", "Q14", "Q15", "Q16", "Q18"]
      .concat(["Q2", "Q21", "Q3", "Q4", "Q5"])
      .sort(),
  );
});

test("each node says which fortunes' constellations hold it", () => {
  const byRef = nodes();
  assert.deepEqual(byRef.get("Q1").fortunes, ["Q1"]);
  assert.deepEqual(byRef.get("Q11").fortunes, ["Q1"]);
  assert.deepEqual(byRef.get("Q14").fortunes.sort(), ["Q4", "Q5"]);
  assert.deepEqual(byRef.get("Q16").fortunes.sort(), ["Q3", "Q4"]);
});

test("a candidate or an ended edge never reaches the map", () => {
  assert.ok(!nodes().has("Q17"), "candidate");
  assert.ok(!edges().includes("Q2>Q21"), "candidate to a fortune");
  assert.ok(!nodes().has("Q19"), "ended");
});

test("an edge carries only what its sources establish, and the sites they are on", () => {
  const byKey = new Map(map.graph().edges.map((e) => [`${e.from}>${e.to}`, e]));
  assert.deepEqual(byKey.get("Q5>Q14"), {
    from: "Q5",
    to: "Q14",
    kind: "owns",
    share_pct: 49,
    controls: false,
    sites: ["example.org"],
  });
  assert.equal(byKey.get("Q4>Q13").share_pct, null, "no source of the share");
});

test("every node has a place and a radius, and no two overlap", () => {
  const list = map.graph().nodes;
  for (const node of list) {
    assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y), node.ref);
    assert.ok(node.r > 0, node.ref);
  }
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i], list[j]];
      assert.ok(
        Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r,
        `${a.ref} and ${b.ref} overlap`,
      );
    }
  }
  const byRef = nodes();
  assert.ok(byRef.get("Q10").r < byRef.get("Q11").r, "a holding is a waypoint");
  assert.ok(byRef.get("Q11").r < byRef.get("Q1").r, "a fortune is larger");
});

test("each node says its level: fortunes 0, a holding adding none", () => {
  const byRef = nodes();
  for (const ref of ["Q1", "Q2", "Q3", "Q4", "Q5"]) {
    assert.equal(byRef.get(ref).level, 0, ref);
  }
  assert.equal(byRef.get("Q10").level, 1, "the holding");
  assert.equal(byRef.get("Q11").level, 1, "through the holding");
  assert.equal(byRef.get("Q18").level, 1, "a relative");
  assert.equal(byRef.get("Q14").level, 1);
});

test("the map is the same from one call to the next, and from one server to the next", () => {
  assert.equal(map.graph(), map.graph(), "not worked out again");
  assert.deepEqual(createMap(db).graph(), map.graph());
});

test("the map is worked out again once the database changes", () => {
  const file = path.join(folder, "map.sqlite");
  db.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`);
  const writer = openDatabase(file);
  const reader = openDatabase(file, { readOnly: true });
  try {
    const live = createMap(reader);
    const before = live.graph();
    assert.ok(!before.nodes.some((n) => n.ref === "Q17"));
    writer.exec(`
      UPDATE edge SET status = 'confirmed', checked_on = '2026-12-01'
      WHERE to_id = 17;
      INSERT INTO source (edge_id, position, url, checked_on, establishes)
      SELECT id, 1, 'https://example.org/new', '2026-12-01', '["fact"]'
      FROM edge WHERE to_id = 17;
    `);
    const after = live.graph();
    assert.notEqual(after, before);
    assert.ok(after.nodes.some((n) => n.ref === "Q17"));
  } finally {
    writer.close();
    reader.close();
  }
});

test("a fortune's detail counts its possessions, minority shares included, and carries its latest estimate", () => {
  const counts = Object.fromEntries(
    ["Q1", "Q2", "Q3", "Q4", "Q5"].map((ref) => [
      ref,
      map.node(ref).fortune.possessions,
    ]),
  );
  assert.deepEqual(counts, { Q1: 3, Q2: 1, Q3: 2, Q4: 3, Q5: 1 });
  assert.deepEqual(map.node("Q1").fortune.estimate, {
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
  assert.equal(map.node("Q2").fortune.estimate, null);
  assert.equal(map.node("Q5").fortune.foreign, true);
  assert.equal(map.node("Q1").fortune.sources.length, 1);
});

test("a ranking that gives only a rank does not hide another's amount in dollars", () => {
  const { estimate } = map.node("Q3").fortune;
  assert.equal(estimate.ranking, "forbes");
  assert.equal(estimate.amount_eur, null);
  assert.equal(estimate.amount_usd, 7300000000);
});

test("each node carries the image its disc shows, the article's last, without its credit", () => {
  const all = nodes();
  assert.deepEqual(all.get("Q11").image, {
    url: "/images/Q11-logo-0123456789ab.png",
    kind: "logo",
  });
  assert.deepEqual(all.get("Q14").image, {
    url: "/images/Q14-article-0123456789ab.jpg",
    kind: "article",
  });
  assert.equal(all.get("Q13").image, null);
  assert.equal(map.node("Q14").image.author, "Une photographe", "the panel's");
});

test("a node's detail comes in full: unmasked description, category, servable image", () => {
  const quotidien = map.node("Q11");
  assert.equal(quotidien.description, "quotidien économique de Holdingco");
  assert.equal(quotidien.category, "media");
  assert.equal(quotidien.kind, "media");
  assert.equal(quotidien.fortune, null);
  assert.equal(quotidien.image.kind, "logo", "the picture has no licence");
  assert.equal(quotidien.image.license, "Public domain");
  assert.equal(map.node("Q17"), null, "only a candidate edge");
  assert.equal(map.node("Q999"), null);
});

test("an edge's detail carries its sources, each dated", () => {
  const edge = map.edge({ from: "Q5", to: "Q14", kind: "owns" });
  assert.equal(edge.share_pct, 49);
  assert.equal(edge.start_on, null);
  assert.deepEqual(edge.sources, [
    {
      url: "https://example.org/article",
      title: null,
      published_on: null,
      checked_on: "2026-12-01",
      establishes: ["fact", "share_pct"],
    },
  ]);
  assert.equal(map.edge({ from: "Q5", to: "Q14", kind: "board_of" }), null);
  assert.equal(map.edge({ from: "Q2", to: "Q21", kind: "owns" }), null);
});

test("a node's detail carries its confirmed, sourced figures, by measure, the latest first", () => {
  const rapport = (year) => ({
    url: `https://example.org/rapport-${year}`,
    title: null,
    published_on: null,
    checked_on: "2026-12-06",
    establishes: ["fact"],
  });
  assert.deepEqual(map.node("Q11").figures, [
    {
      measure: "revenue",
      period: "2024",
      amount: 320000000,
      currency: "EUR",
      sources: [rapport(2024)],
    },
    {
      measure: "revenue",
      period: "2023",
      amount: 300000000,
      currency: "EUR",
      sources: [rapport(2023)],
    },
    {
      measure: "employees",
      period: "2024",
      amount: 1200,
      currency: null,
      sources: [rapport(2024)],
    },
  ]);
  assert.deepEqual(map.node("Q12").figures, []);
});

test("an edge's detail carries its price only when a source states it", () => {
  assert.deepEqual(map.edge({ from: "Q10", to: "Q11", kind: "owns" }).price, {
    amount: 150000000,
    currency: "EUR",
  });
  assert.equal(map.edge({ from: "Q4", to: "Q14", kind: "owns" }).price, null);
});

test("a node's preview asks who owns it, or what a fortune owns, and names the map it is on", () => {
  assert.equal(map.preview("Q11").heading, "Qui possède Le Quotidien ?");
  assert.match(map.preview("Q11").description, /sur la carte de Personne Un/);
  assert.equal(map.preview("Q1").heading, "Que possède Personne Un ?");
  assert.equal(map.preview("Q18").heading, "Fille Un", "a relative");
  assert.equal(map.preview("Q17"), null, "only a candidate edge");
  assert.equal(map.preview("Q999"), null);
});
