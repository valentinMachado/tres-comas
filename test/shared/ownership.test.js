import { test } from "node:test";
import assert from "node:assert/strict";
import { fortunesOf } from "../../src/shared/ownership.js";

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
