import { test } from "node:test";
import assert from "node:assert/strict";
import {
  frenchAmount,
  frenchDate,
  frenchShare,
  sourceSite,
  wikidataUrl,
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

test("an amount in dollars keeps its currency", () => {
  assert.equal(
    frenchAmount(171_000_000_000, "$"),
    frenchAmount(171e9).replace("€", "$"),
  );
  assert.match(frenchAmount(171_000_000_000, "$"), /^171.Md\$$/);
});

test("an amount reads in billions or millions of euros", () => {
  assert.equal(frenchAmount(12_345_000_000), "12,3 Md€");
  assert.equal(frenchAmount(1_000_000_000), "1 Md€");
  assert.equal(frenchAmount(850_000_000), "850 M€");
});

test("only an entity named by its QID has a Wikidata page", () => {
  assert.equal(wikidataUrl("Q90"), "https://www.wikidata.org/wiki/Q90");
  assert.equal(wikidataUrl("chateau-sans-qid"), null);
  assert.equal(wikidataUrl("Q90/../x"), null);
});
