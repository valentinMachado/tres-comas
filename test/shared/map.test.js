import { test } from "node:test";
import assert from "node:assert/strict";
import { isCategory } from "../../src/shared/categories.js";
import { EDGE_KINDS } from "../../src/shared/edge-kinds.js";
import {
  BEND,
  PICTURES,
  RADII,
  STROKES,
  SWATCHES,
  bendsOf,
  byImportance,
  couplesOf,
  curveOf,
  edgeKey,
  foldFamily,
  fortuneLinksOf,
  holdingsOf,
  initialsOf,
  isWaypoint,
  pictureOf,
  placeLabels,
  radiiOf,
  sitesOf,
  sourcesOf,
  strokeOf,
  swatchOf,
} from "../../src/shared/map.js";

/** A node as `radiiOf` reads it. */
const sized = (category, fortune = null, holds = 0) => ({
  category,
  fortune,
  holds,
});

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

test("a sibling tie folds into the fan of a parent both share on the map", () => {
  const edges = [
    { from: "P", to: "A", kind: "parent_of" },
    { from: "P", to: "B", kind: "parent_of" },
    { from: "A", to: "B", kind: "sibling_of" },
    { from: "B", to: "C", kind: "sibling_of" },
    { from: "A", to: "X", kind: "owns" },
  ];
  assert.deepEqual(
    foldFamily(edges).map((e) => `${e.from}${e.to}`),
    ["PA", "PB", "BC", "AX"],
  );
});

test("a web of siblings keeps only the lines that join someone new", () => {
  // J, M and N share G; V, with no parent on the map, is tied to all three.
  const edges = [
    { from: "G", to: "J", kind: "parent_of" },
    { from: "G", to: "M", kind: "parent_of" },
    { from: "G", to: "N", kind: "parent_of" },
    { from: "J", to: "M", kind: "sibling_of" },
    { from: "J", to: "V", kind: "sibling_of" },
    { from: "M", to: "V", kind: "sibling_of" },
    { from: "N", to: "V", kind: "sibling_of" },
    { from: "X", to: "Y", kind: "sibling_of" },
    { from: "Y", to: "Z", kind: "sibling_of" },
    { from: "X", to: "Z", kind: "sibling_of" },
  ];
  assert.deepEqual(
    foldFamily(edges)
      .filter((e) => e.kind === "sibling_of")
      .map((e) => `${e.from}${e.to}`),
    ["JV", "XY", "YZ"],
  );
});

test("a member whose parent is in the same family is shown through the parent", () => {
  const edges = [
    { from: "A", to: "F", kind: "member_of" },
    { from: "A", to: "B", kind: "parent_of" },
    { from: "B", to: "F", kind: "member_of" },
    { from: "B", to: "G", kind: "member_of" },
    { from: "S", to: "F", kind: "member_of" },
    { from: "A", to: "S", kind: "spouse_of" },
  ];
  assert.deepEqual(
    foldFamily(edges).map((e) => `${e.from}${e.to}`),
    ["AF", "AB", "BG", "SF", "AS"],
  );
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

test("a company grows with what it holds at any depth, a holding stays a waypoint", () => {
  const [big, half, none, holding] = radiiOf([
    sized("industry", null, 8),
    sized("media", null, 2),
    sized("media", null, 0),
    sized("holding", null, 40),
  ]);
  assert.equal(big, RADII.nodeMax, "the holding's count is not the scale");
  assert.equal(half, RADII.node + (RADII.nodeMax - RADII.node) / 2);
  assert.equal(none, RADII.node);
  assert.equal(holding, RADII.waypoint);
  assert.ok(big < RADII.fortuneMin, "a company stays smaller than a fortune");
});

test("what a node holds counts every possession below it once, through holdings", () => {
  const counts = holdingsOf(
    [
      { from: "A", to: "H", kind: "owns" },
      { from: "H", to: "B", kind: "owns" },
      { from: "H", to: "C", kind: "owns" },
      { from: "A", to: "C", kind: "owns" },
      { from: "C", to: "A", kind: "owns" },
      { from: "A", to: "K", kind: "board_of" },
    ],
    (id) => id !== "H",
  );
  assert.equal(counts.get("A"), 2, "B and C, not the holding, C once");
  assert.equal(counts.get("H"), 3, "B, C, and A through C's cross-holding");
  assert.equal(counts.has("B"), false);
});

test("a holding or a group is a waypoint, a possession is not", () => {
  assert.ok(isWaypoint("holding"));
  assert.ok(isWaypoint("group"));
  assert.ok(!isWaypoint("media"));
  assert.ok(!isWaypoint(null));
});

test("a node tied by a line to both fortunes carries no link between them", () => {
  const nodes = [
    { ref: "A", fortune: true, fortunes: ["A"] },
    { ref: "N", fortune: true, fortunes: ["N"] },
    { ref: "D", fortune: false, fortunes: ["A", "N"] },
    { ref: "P", fortune: false, fortunes: ["A", "N"] },
  ];
  const edges = [
    { from: "A", to: "D", kind: "parent_of" },
    { from: "N", to: "D", kind: "spouse_of" },
    { from: "A", to: "P", kind: "owns", controls: true },
  ];
  assert.deepEqual(fortuneLinksOf(nodes, edges), [
    { key: "A|N", from: "A", to: "N", carriers: ["P"] },
  ]);
  assert.deepEqual(fortuneLinksOf(nodes.slice(0, 3), edges), []);
});

test("a node the lines lead up to both fortunes through holdings carries no link", () => {
  // Courbit and Bolloré: Banijay held by a holding of each, no direct line.
  const nodes = [
    { ref: "C", fortune: true, fortunes: ["C"] },
    { ref: "B", fortune: true, fortunes: ["B"] },
    { ref: "lov", fortune: false, fortunes: ["C"] },
    { ref: "vivendi", fortune: false, fortunes: ["B"] },
    { ref: "banijay", fortune: false, fortunes: ["B", "C"] },
  ];
  const edges = [
    { from: "C", to: "lov", kind: "owns", controls: true },
    { from: "lov", to: "banijay", kind: "owns", controls: false },
    { from: "B", to: "vivendi", kind: "owns", controls: false },
    { from: "vivendi", to: "banijay", kind: "owns", controls: true },
  ];
  assert.deepEqual(fortuneLinksOf(nodes, edges), []);
  // A line not drawn leaves the tie to the link.
  assert.deepEqual(fortuneLinksOf(nodes, edges.slice(0, 3)), [
    { key: "B|C", from: "B", to: "C", carriers: ["banijay"] },
  ]);
});

test("two fortunes sharing nodes are linked, with the nodes that carry the link", () => {
  const links = fortuneLinksOf([
    { ref: "G", fortune: true, fortunes: ["G"], level: 0 },
    { ref: "F", fortune: true, fortunes: ["F"], level: 0 },
    { ref: "P", fortune: false, fortunes: ["G", "F"], level: 2 },
    { ref: "Q", fortune: false, fortunes: ["F", "G", "L"], level: 1 },
    { ref: "R", fortune: false, fortunes: ["F"], level: 1 },
  ]);
  assert.deepEqual(links, [
    { key: "F|G", from: "F", to: "G", carriers: ["P", "Q"] },
    { key: "F|L", from: "F", to: "L", carriers: ["Q"] },
    { key: "G|L", from: "G", to: "L", carriers: ["Q"] },
  ]);
});

test("labels claim room by importance: fortunes, then size, then depth", () => {
  const node = (label, fortune, r, level) => ({ label, fortune, r, level });
  const sorted = [
    node("Petit profond", false, 7, 3),
    node("Grand", false, 12, 2),
    node("Fortune", true, 16, 0),
    node("Petit proche", false, 7, 1),
  ].sort(byImportance);
  assert.deepEqual(
    sorted.map((n) => n.label),
    ["Fortune", "Grand", "Petit proche", "Petit profond"],
  );
});

test("a label is kept unless it overlaps one kept before it", () => {
  const one = (key, x, y, w, h = 14) => ({ key, options: [{ x, y, w, h }] });
  const kept = placeLabels([
    one("a", 0, 0, 100),
    one("b", 90, 10, 50),
    one("c", 101, 0, 50),
    one("d", 0, 13, 300),
    one("e", -500, 400, 30),
  ]);
  assert.deepEqual([...kept.keys()].sort(), ["a", "c", "e"]);
});

test("a label takes its first free place, around obstacles, or none", () => {
  const box = (x, y) => ({ x, y, w: 40, h: 10 });
  const kept = placeLabels(
    [
      { key: "a", options: [box(0, 0)] },
      { key: "b", options: [box(10, 5), box(10, 20), box(10, 40)] },
      { key: "c", options: [box(100, 0), box(200, 0)] },
      { key: "d", options: [box(0, 0), box(10, 22)] },
    ],
    { obstacles: [{ x: 95, y: -5, w: 20, h: 20 }] },
  );
  assert.deepEqual(kept.get("b"), box(10, 20), "below a, the second place");
  assert.deepEqual(kept.get("c"), box(200, 0), "away from the disc");
  assert.equal(kept.has("d"), false, "both places taken");
});

test("a fortune with nothing to show still has a size", () => {
  assert.deepEqual(radiiOf([sized(null, fortune(0))]), [RADII.fortuneMin]);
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

test("a first edge is straight, as the layout measured it", () => {
  assert.equal(BEND.first, 0);
  assert.ok(BEND.step > 0 && BEND.link > 0);
});

test("a child of a couple is drawn once, from the middle of their line", () => {
  const edges = [
    { from: "M", to: "W", kind: "spouse_of" },
    { from: "M", to: "C", kind: "parent_of" },
    { from: "W", to: "C", kind: "parent_of" },
    { from: "M", to: "D", kind: "parent_of" },
    { from: "X", to: "E", kind: "parent_of" },
    { from: "W", to: "E", kind: "parent_of" },
  ];
  assert.deepEqual(
    [...couplesOf(edges)],
    [["M|C|parent_of", { spouse: "M|W|spouse_of", folded: "W|C|parent_of" }]],
  );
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

test("a disc shows its image or initials once large enough on screen, whatever its size", () => {
  assert.equal(pictureOf(RADII.fortuneMax, 0.1), 0, "a far fortune: none");
  assert.equal(pictureOf(10, PICTURES.from / 10), 0, "starts at `from`");
  assert.equal(pictureOf(10, PICTURES.whole / 10), 1, "whole at `whole`");
  const between = pictureOf(10, (PICTURES.from + PICTURES.whole) / 20);
  assert.ok(between > 0 && between < 1);
  assert.equal(
    pictureOf(RADII.waypoint, 4),
    pictureOf(RADII.waypoint * 2, 2),
    "only the radius on screen counts",
  );
});

test("the initials skip articles and the kind, keep an acronym, leave brackets out", () => {
  assert.equal(initialsOf("Le Monde"), "M");
  assert.equal(initialsOf("Famille Mulliez"), "M");
  assert.equal(initialsOf("Groupe Bolloré"), "B");
  assert.equal(initialsOf("Fondation Louis Vuitton"), "FL");
  assert.equal(initialsOf("Éditions Grasset"), "ÉG");
  assert.equal(initialsOf("L'Oréal"), "O");
  assert.equal(initialsOf("TF1"), "TF");
  assert.equal(initialsOf("Kering"), "K");
  assert.equal(initialsOf("Château Cheval Blanc (vignoble)"), "CC");
  assert.equal(initialsOf("Les Échos"), "É");
  assert.equal(initialsOf("Le Groupe"), "LG", "a name of only skipped words");
  assert.equal(initialsOf("—"), "");
});
