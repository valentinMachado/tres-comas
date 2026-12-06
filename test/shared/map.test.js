import { test } from "node:test";
import assert from "node:assert/strict";
import { isCategory } from "../../src/shared/categories.js";
import { EDGE_KINDS } from "../../src/shared/edge-kinds.js";
import {
  BEND,
  RADII,
  STROKES,
  SWATCHES,
  bendsOf,
  curveOf,
  edgeKey,
  layoutMap,
  radiiOf,
  sitesOf,
  sourcesOf,
  strokeOf,
  swatchOf,
} from "../../src/shared/map.js";

/** A node as `radiiOf` reads it. */
const sized = (category, fortune = null) => ({ category, fortune });

/** A fortune's measures. */
const fortune = (possessions, amount_eur = null) => ({
  possessions,
  amount_eur,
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
  assert.equal(edgeKey({ from: "G", to: "P", kind: "owns" }), "G|P|owns");
});

test("a fortune grows with its possessions, unless every fortune has an amount", () => {
  const [small, large, plain, holding] = radiiOf([
    sized(null, fortune(1)),
    sized(null, fortune(4)),
    sized("media"),
    sized("holding"),
  ]);
  assert.equal(large, RADII.fortuneMax);
  assert.equal(
    small,
    RADII.fortuneMin + (RADII.fortuneMax - RADII.fortuneMin) / 2,
  );
  assert.equal(plain, RADII.node);
  assert.equal(holding, RADII.waypoint);

  const [rich, poorer] = radiiOf([
    sized(null, fortune(1, 40e9)),
    sized(null, fortune(9, 10e9)),
  ]);
  assert.ok(rich > poorer);

  const [amounted, counted] = radiiOf([
    sized(null, fortune(1, 40e9)),
    sized(null, fortune(4)),
  ]);
  assert.ok(counted > amounted, "counts, as one amount is missing");
});

test("a fortune with nothing to show still has a size", () => {
  assert.deepEqual(radiiOf([sized(null, fortune(0))]), [RADII.fortuneMin]);
});

/**
 * Two fortunes F and G sharing P, each with a chain of its own, and a loose
 * fortune L.
 */
const NODES = [
  { id: "F", r: 30, fortune: true, fortunes: ["F"] },
  { id: "G", r: 20, fortune: true, fortunes: ["G"] },
  { id: "L", r: 16, fortune: true, fortunes: ["L"] },
  { id: "P", r: 7, fortune: false, fortunes: ["F", "G"] },
  ...["F1", "F2", "F3"].map((id) => ({
    id,
    r: 7,
    fortune: false,
    fortunes: ["F"],
  })),
  { id: "G1", r: 4, fortune: false, fortunes: ["G"] },
  { id: "L1", r: 7, fortune: false, fortunes: ["L"] },
];
const EDGES = [
  { from: "F", to: "F1", kind: "owns", controls: true },
  { from: "F1", to: "F2", kind: "owns", controls: true },
  { from: "F1", to: "F3", kind: "owns", controls: false },
  { from: "F2", to: "P", kind: "owns", controls: true },
  { from: "G", to: "G1", kind: "owns", controls: true },
  { from: "G1", to: "P", kind: "owns", controls: false },
  { from: "L", to: "L1", kind: "member_of" },
  { from: "L1", to: "nowhere", kind: "owns" },
];

const gap = (places, a, b) =>
  Math.hypot(
    places.get(a).x - places.get(b).x,
    places.get(a).y - places.get(b).y,
  );

test("the layout places every node, none over another", () => {
  const places = layoutMap(NODES, EDGES);
  assert.deepEqual([...places.keys()].sort(), NODES.map((n) => n.id).sort());
  for (let i = 0; i < NODES.length; i++) {
    for (let j = i + 1; j < NODES.length; j++) {
      const [a, b] = [NODES[i], NODES[j]];
      assert.ok(gap(places, a.id, b.id) >= a.r + b.r, `${a.id}, ${b.id}`);
    }
  }
});

test("the same graph and seed land the same, another seed elsewhere", () => {
  assert.deepEqual(layoutMap(NODES, EDGES), layoutMap(NODES, EDGES));
  assert.notDeepEqual(
    layoutMap(NODES, EDGES),
    layoutMap(NODES, EDGES, { seed: 2 }),
  );
});

test("a node stays near its fortune, a shared one between its fortunes", () => {
  const places = layoutMap(NODES, EDGES);
  assert.ok(gap(places, "L1", "L") < gap(places, "L1", "F"));
  assert.ok(gap(places, "F1", "F") < gap(places, "F1", "G"));
  assert.ok(gap(places, "P", "F") < gap(places, "P", "L"));
  assert.ok(gap(places, "P", "G") < gap(places, "P", "L"));
});

test("an edge between two nodes bends, a second between the same pair further, either way round", () => {
  const bends = bendsOf([
    { from: "A", to: "B", kind: "owns" },
    { from: "B", to: "A", kind: "board_of" },
    { from: "A", to: "C", kind: "owns" },
  ]);
  assert.equal(bends.get("A|B|owns"), BEND.first);
  assert.equal(bends.get("B|A|board_of"), -(BEND.first + BEND.step));
  assert.equal(bends.get("A|C|owns"), BEND.first);
});

test("a curve runs from rim to rim, its middle off the chord by its bend", () => {
  const from = { x: 0, y: 0, r: 10 };
  const to = { x: 100, y: 0, r: 5 };
  const straight = curveOf(from, to, 0);
  assert.equal(straight.d, "M10 0 Q50 0 94 0");
  assert.deepEqual(straight.mid, { x: 51, y: 0 });

  const bent = curveOf(from, to, 0.2);
  assert.ok(bent.mid.y < 0, "to the left of the way from → to, y down");
  // About half the control point's offset, the ends being cut at the rims.
  assert.ok(bent.mid.y < -10 && bent.mid.y > -12, String(bent.mid.y));
  assert.equal(curveOf(to, from, -0.2).mid.y, bent.mid.y, "the same side");
});

test("the sites of a fact's sources, each once, in their order", () => {
  assert.deepEqual(
    sitesOf([
      { url: "https://www.lemonde.fr/a" },
      { url: "https://lemonde.fr/b" },
      { url: "https://www.amf-france.org/c" },
      { url: "javascript:alert(1)" },
    ]),
    ["lemonde.fr", "amf-france.org"],
  );
});

test("the sources of the edges, by site, the most cited first", () => {
  assert.deepEqual(
    sourcesOf([
      { sites: ["basta.media", "acrimed.org"] },
      { sites: ["basta.media"] },
      { sites: [] },
    ]),
    [
      { site: "basta.media", count: 2 },
      { site: "acrimed.org", count: 1 },
    ],
  );
});

test("a node's swatch: a fortune, eight categories of their own, the rest shared, holdings small", () => {
  assert.equal(swatchOf({ fortune: true, category: null }), "fortune");
  assert.equal(swatchOf({ fortune: false, category: "media" }), "media");
  assert.equal(swatchOf({ fortune: false, category: "sport" }), "other");
  assert.equal(swatchOf({ fortune: false, category: null }), "other");
  assert.equal(swatchOf({ fortune: false, category: "holding" }), "waypoint");
  assert.equal(swatchOf({ fortune: false, category: "group" }), "waypoint");
  const own = Object.keys(SWATCHES).filter((code) => isCategory(code));
  assert.equal(own.length, 8, "as many hues as the checked palette has");
});
