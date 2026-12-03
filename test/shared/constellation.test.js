import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RADII,
  STROKES,
  edgeKey,
  radiusOf,
  sitesOf,
  sourcesOf,
  strokeOf,
  visibleGraph,
} from "../../src/shared/constellation.js";
import { EDGE_KINDS } from "../../src/shared/edge-kinds.js";

/** A node in the API's shape. */
const node = (ref, fortune = null) => ({
  ref,
  label: ref,
  kind: "company",
  category: null,
  description: null,
  image: null,
  fortune,
});

/** An edge in the API's shape. */
const edge = (
  from,
  to,
  kind = "owns",
  controls = true,
  url = "https://a.example/",
) => ({
  from,
  to,
  kind,
  share_pct: null,
  controls,
  start_on: null,
  sources: [{ url, checked_on: "2026-12-01", establishes: ["fact"] }],
});

const fortune = (possessions, amount = null) => ({
  label: "x",
  foreign: false,
  possessions,
  estimate: amount == null ? null : { amount_eur: amount },
});

test("every kind of edge has a stroke the legend names", () => {
  for (const kind of Object.keys(EDGE_KINDS)) {
    assert.ok(STROKES[strokeOf({ kind, controls: true })], kind);
    assert.ok(STROKES[strokeOf({ kind, controls: false })], kind);
  }
});

test("a line says control, minority share, family or board seat", () => {
  assert.equal(strokeOf({ kind: "owns", controls: true }), "control");
  assert.equal(strokeOf({ kind: "owns", controls: false }), "minority");
  assert.equal(strokeOf({ kind: "member_of" }), "family");
  assert.equal(strokeOf({ kind: "parent_of" }), "family");
  assert.equal(strokeOf({ kind: "spouse_of" }), "family");
  assert.equal(strokeOf({ kind: "board_of" }), "board");
});

test("folded, only the fortunes are on screen", () => {
  const overview = [node("F", fortune(2)), node("G", fortune(1))];
  const { nodes, edges } = visibleGraph(overview, []);
  assert.deepEqual([...nodes.keys()], ["F", "G"]);
  assert.equal(edges.size, 0);
});

test("unfolded fortunes add their subgraphs, a shared possession once, linking both", () => {
  const overview = [node("F", fortune(2)), node("G", fortune(1))];
  const f = {
    nodes: [overview[0], node("H"), node("P"), overview[1]],
    edges: [edge("F", "H"), edge("H", "P"), edge("G", "P", "owns", false)],
  };
  const g = {
    nodes: [overview[1], node("P"), overview[0], node("H")],
    edges: [edge("G", "P", "owns", false), edge("H", "P")],
  };
  const { nodes, edges } = visibleGraph(overview, [f, g]);
  assert.deepEqual([...nodes.keys()].sort(), ["F", "G", "H", "P"]);
  assert.deepEqual([...edges.keys()].sort(), [
    "F|H|owns",
    "G|P|owns",
    "H|P|owns",
  ]);
  assert.equal(edgeKey(edge("G", "P")), "G|P|owns");
});

test("a fortune grows with its possessions, unless every fortune has an amount", () => {
  const small = node("F", fortune(1));
  const large = node("G", fortune(4));
  const byCount = radiusOf([small, large]);
  assert.equal(byCount(large), RADII.fortuneMax);
  assert.equal(
    byCount(small),
    RADII.fortuneMin + (RADII.fortuneMax - RADII.fortuneMin) / 2,
  );
  assert.equal(byCount(node("P")), RADII.node);

  const rich = node("F", fortune(1, 40e9));
  const poorer = node("G", fortune(9, 10e9));
  const byAmount = radiusOf([rich, poorer]);
  assert.ok(byAmount(rich) > byAmount(poorer));

  const mixed = radiusOf([rich, large]);
  assert.ok(mixed(large) > mixed(rich), "counts, as one amount is missing");
});

test("a fortune with nothing to show still has a size", () => {
  const empty = node("F", fortune(0));
  assert.equal(radiusOf([empty])(empty), RADII.fortuneMin);
});

test("the sources of the edges, by site, the most cited first", () => {
  const edges = [
    edge("A", "B", "owns", true, "https://www.basta.media/a"),
    edge("B", "C", "owns", true, "https://basta.media/b"),
    edge("C", "D", "owns", true, "https://www.acrimed.org/x"),
    edge("D", "E", "owns", true, "javascript:alert(1)"),
  ];
  assert.deepEqual(sourcesOf(edges), [
    { site: "basta.media", count: 2 },
    { site: "acrimed.org", count: 1 },
  ]);
});

test("an edge counts once for each site its sources are on", () => {
  const twice = edge("A", "B");
  twice.sources = [
    {
      url: "https://www.lemonde.fr/a",
      checked_on: "2026-12-01",
      establishes: ["fact"],
    },
    {
      url: "https://lemonde.fr/b",
      checked_on: "2026-12-01",
      establishes: ["share_pct"],
    },
    {
      url: "https://www.amf-france.org/c",
      checked_on: "2026-12-02",
      establishes: ["controls"],
    },
  ];
  assert.deepEqual(sitesOf(twice), ["lemonde.fr", "amf-france.org"]);
  assert.deepEqual(
    sourcesOf([
      twice,
      edge("B", "C", "owns", true, "https://amf-france.org/d"),
    ]),
    [
      { site: "amf-france.org", count: 2 },
      { site: "lemonde.fr", count: 1 },
    ],
  );
});
