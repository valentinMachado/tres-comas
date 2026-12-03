import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ESTABLISHABLE,
  FACT,
  assertedFields,
  citationsOf,
  sourcedValue,
} from "../../src/shared/sources.js";

const sources = [
  { url: "https://a.example/", checked_on: "2026-12-03", establishes: [FACT] },
  {
    url: "https://b.example/",
    checked_on: "2026-12-03",
    establishes: ["share_pct", "start_on"],
  },
  {
    url: "https://c.example/",
    checked_on: "2026-12-03",
    establishes: [FACT, "share_pct"],
  },
];

test("an entry asserts the fact and each value it holds", () => {
  assert.deepEqual(
    assertedFields(
      { controls: true, share_pct: 0, start_on: null, end_on: "2020" },
      ESTABLISHABLE.edges,
    ),
    [FACT, "controls", "share_pct", "end_on"],
  );
  assert.deepEqual(
    assertedFields({ controls: false }, ESTABLISHABLE.edges),
    [FACT],
    "no control states nothing to back",
  );
  assert.deepEqual(assertedFields({ label: "x" }, ESTABLISHABLE.fortunes), [
    FACT,
  ]);
});

test("a value is cited by the numbers of the sources establishing it", () => {
  assert.deepEqual(citationsOf(sources, FACT), [1, 3]);
  assert.deepEqual(citationsOf(sources, "share_pct"), [2, 3]);
  assert.deepEqual(citationsOf(sources, "controls"), []);
});

test("a value no source establishes is withheld", () => {
  assert.equal(sourcedValue(sources, "start_on", "2001"), "2001");
  assert.equal(sourcedValue(sources, "controls", true), null);
  assert.equal(sourcedValue([], FACT, 1), null);
});
