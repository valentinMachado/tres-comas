import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CURRENCIES,
  MEASURES,
  UNITS,
  fitsMeasure,
  hasCurrency,
  isCurrency,
  isMeasure,
} from "../../src/shared/measures.js";

test("every measure has French words and a known unit", () => {
  for (const [code, measure] of Object.entries(MEASURES)) {
    assert.ok(measure.label.length > 0, code);
    assert.ok(Object.hasOwn(UNITS, measure.unit), code);
  }
});

test("a measure and a currency are named by their codes only", () => {
  assert.equal(isMeasure("revenue"), true);
  assert.equal(isMeasure("toString"), false);
  assert.equal(isMeasure(null), false);
  assert.equal(isCurrency("EUR"), true);
  assert.equal(isCurrency("eur"), false);
  assert.equal(isCurrency("XYZ"), false);
  for (const code of Object.keys(CURRENCIES)) assert.match(code, /^[A-Z]{3}$/);
});

test("an amount fits its measure's unit", () => {
  assert.equal(fitsMeasure("net_income", -5e6), true, "a loss");
  assert.equal(fitsMeasure("employees", 1200), true);
  assert.equal(fitsMeasure("employees", 12.5), false);
  assert.equal(fitsMeasure("employees", -1), false);
  assert.equal(fitsMeasure("audience_share", 18.4), true);
  assert.equal(fitsMeasure("audience_share", 101), false);
  assert.equal(fitsMeasure("revenue", Number.NaN), false);
  assert.equal(fitsMeasure("revenue", "1e9"), false);
  assert.equal(fitsMeasure("growth", 1), false);
});

test("only an amount of money has a currency", () => {
  assert.equal(hasCurrency("revenue"), true);
  assert.equal(hasCurrency("share_capital"), true);
  assert.equal(hasCurrency("employees"), false);
  assert.equal(hasCurrency("audience_share"), false);
});
