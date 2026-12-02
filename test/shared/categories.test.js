import { test } from "node:test";
import assert from "node:assert/strict";
import { CATEGORIES, isCategory } from "../../src/shared/categories.js";

test("the categories are the eleven of the data model, each labelled", () => {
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
