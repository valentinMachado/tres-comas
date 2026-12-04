import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CATEGORIES,
  isCategory,
  isPossessionCategory,
} from "../../src/shared/categories.js";

test("the categories are the data model's eleven and the two links of a chain, each labelled", () => {
  assert.deepEqual(Object.keys(CATEGORIES), [
    "media",
    "luxury",
    "retail",
    "sport",
    "wine",
    "art",
    "prestige",
    "industry",
    "food",
    "finance",
    "family",
    "holding",
    "group",
  ]);
  for (const { label } of Object.values(CATEGORIES)) {
    assert.equal(typeof label, "string");
    assert.notEqual(label, "");
  }
});

test("the table cannot be changed at run time", () => {
  assert.throws(() => {
    CATEGORIES.media.label = "autre";
  }, TypeError);
});

test("isCategory accepts a code and nothing else", () => {
  assert.equal(isCategory("media"), true);
  assert.equal(isCategory("toString"), false);
  assert.equal(isCategory("Médias"), false);
  assert.equal(isCategory(undefined), false);
});

test("isPossessionCategory leaves out the links of a chain and no category", () => {
  assert.equal(isPossessionCategory("media"), true);
  assert.equal(isPossessionCategory("family"), true);
  assert.equal(isPossessionCategory("holding"), false);
  assert.equal(isPossessionCategory("group"), false);
  assert.equal(isPossessionCategory(null), false);
  assert.equal(isPossessionCategory("toString"), false);
});
