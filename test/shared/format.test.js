import { test } from "node:test";
import assert from "node:assert/strict";
import {
  frenchDate,
  frenchShare,
  sourceSite,
} from "../../src/shared/format.js";

test("a date reads as a day, a month or a year", () => {
  assert.equal(frenchDate("2026-12-01"), "1er décembre 2026");
  assert.equal(frenchDate("2026-08-15"), "15 août 2026");
  assert.equal(frenchDate("2007-05"), "mai 2007");
  assert.equal(frenchDate("2007"), "2007");
  assert.equal(frenchDate("2007-13"), "2007-13");
  assert.equal(frenchDate("hier"), "hier");
});

test("a share reads the French way", () => {
  assert.equal(frenchShare(48), "48 %");
  assert.equal(frenchShare(12.5), "12,5 %");
});

test("a source is named by its site, and only http or https is one", () => {
  assert.equal(sourceSite("https://www.lemonde.fr/a/b?c"), "lemonde.fr");
  assert.equal(sourceSite("http://Basta.media"), "basta.media");
  assert.equal(sourceSite("https://example.org:8080/x"), "example.org");
  assert.equal(sourceSite("javascript:alert(1)"), null);
  assert.equal(sourceSite("https://user@evil.example/"), null);
  assert.equal(sourceSite("ftp://example.org/"), null);
});
