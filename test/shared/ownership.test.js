import { test } from "node:test";
import assert from "node:assert/strict";
import { fortunesOf, levelsOf } from "../../src/shared/ownership.js";

/** An edge in the walk's shape. */
const edge = (from, to, kind = "owns", controls = true) => ({
  from,
  to,
  kind,
  controls,
});

const fortunes = new Set(["F", "G"]);
const isFortune = (id) => fortunes.has(id);

test("a possession leads up to its fortune through a holding, with the chain", () => {
  const edges = [edge("H", "P"), edge("F", "H")];
  const reached = fortunesOf("P", edges, isFortune);
  assert.deepEqual([...reached.keys()], ["F"]);
  assert.deepEqual(reached.get("F"), [edges[0], edges[1]]);
});

test("a minority share does not make the answer, but links", () => {
  const edges = [edge("F", "P"), edge("G", "P", "owns", false)];
  assert.deepEqual([...fortunesOf("P", edges, isFortune).keys()], ["F"]);
  assert.deepEqual(
    [...fortunesOf("P", edges, isFortune, { linked: true }).keys()].sort(),
    ["F", "G"],
  );
});

test("a board seat links a fortune, never hands it the company", () => {
  const edges = [edge("F", "P"), edge("G", "P", "board_of")];
  assert.deepEqual([...fortunesOf("P", edges, isFortune).keys()], ["F"]);
  assert.ok(fortunesOf("P", edges, isFortune, { linked: true }).has("G"));
});

test("two controlling fortunes are both reached: the caller sees the ambiguity", () => {
  const edges = [edge("F", "P"), edge("G", "H"), edge("H", "P")];
  assert.equal(fortunesOf("P", edges, isFortune).size, 2);
});

test("a person leads to the family they are a member of", () => {
  const edges = [edge("X", "P"), edge("X", "F", "member_of")];
  const reached = fortunesOf("P", edges, isFortune);
  assert.deepEqual([...reached.keys()], ["F"]);
});

test("a relative belongs to the family, either end of a kinship edge", () => {
  assert.ok(fortunesOf("R", [edge("F", "R", "parent_of")], isFortune).has("F"));
  assert.ok(fortunesOf("R", [edge("R", "F", "spouse_of")], isFortune).has("F"));
});

test("kinship is followed from the thing asked about only", () => {
  // P is owned by X, X's parent is the fortune: X's company is not F's.
  const edges = [edge("X", "P"), edge("F", "X", "parent_of")];
  assert.equal(fortunesOf("P", edges, isFortune).size, 0);
});

test("the walk stops at the first fortune, and survives a cycle", () => {
  const edges = [
    edge("F", "P"),
    edge("G", "F"),
    edge("P", "H"),
    edge("H", "P"),
  ];
  assert.deepEqual([...fortunesOf("P", edges, isFortune).keys()], ["F"]);
});

test("an unknown kind is ignored", () => {
  assert.equal(fortunesOf("P", [edge("F", "P", "likes")], isFortune).size, 0);
});

/**
 * F's constellation, with a holding chain, a member and relatives, and G's
 * minority share in B; X and Z hang from relatives, whom the walk does not
 * go on from.
 */
const DEEP = [
  edge("F", "A"),
  edge("A", "B"),
  edge("G", "B", "owns", false),
  edge("F", "H"),
  edge("H", "H2"),
  edge("H2", "C"),
  edge("C", "D"),
  edge("F", "K", "parent_of"),
  edge("K", "X"),
  edge("M", "F", "member_of"),
  edge("M", "Y", "board_of"),
  edge("M", "S", "sibling_of"),
  edge("S", "Z"),
];
const waypoints = new Set(["H", "H2"]);

test("a level counts the hops down from the nearest fortune, holdings adding none", () => {
  const levels = levelsOf(DEEP, isFortune, (id) => waypoints.has(id));
  assert.deepEqual(Object.fromEntries([...levels].sort()), {
    A: 1,
    B: 1,
    C: 1,
    D: 2,
    F: 0,
    G: 0,
    H: 1,
    H2: 1,
    K: 1,
    M: 1,
    S: 2,
    Y: 2,
  });
});

test("the levels reach exactly what the linked walk leads up to a fortune", () => {
  const levels = levelsOf(DEEP, isFortune, () => false);
  const ends = new Set(DEEP.flatMap((e) => [e.from, e.to]));
  for (const id of ends) {
    if (isFortune(id)) continue;
    const reached = fortunesOf(id, DEEP, isFortune, { linked: true }).size > 0;
    assert.equal(levels.has(id), reached, id);
  }
});
