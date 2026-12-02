import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EDGE_KINDS,
  canonicalEnds,
  isEdgeKind,
} from "../../src/shared/edge-kinds.js";

test("every kind has a French label and says whether it is symmetric", () => {
  for (const [code, kind] of Object.entries(EDGE_KINDS)) {
    assert.ok(isEdgeKind(code));
    assert.equal(typeof kind.label, "string");
    assert.equal(typeof kind.symmetric, "boolean");
    assert.ok(["from", "to", "kin"].includes(kind.holder), code);
    assert.ok(["always", "controls", "never"].includes(kind.belongs), code);
  }
  assert.equal(isEdgeKind("friend_of"), false);
  assert.equal(isEdgeKind("toString"), false);
});

test("a symmetric edge has one order, a directed one keeps its own", () => {
  assert.deepEqual(canonicalEnds("spouse_of", 9, 3), [3, 9]);
  assert.deepEqual(canonicalEnds("spouse_of", 3, 9), [3, 9]);
  assert.deepEqual(canonicalEnds("sibling_of", "Q2", "Q1"), ["Q1", "Q2"]);
  assert.deepEqual(canonicalEnds("owns", 9, 3), [9, 3]);
});
