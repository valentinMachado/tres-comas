import { test } from "node:test";
import assert from "node:assert/strict";
import {
  frenchAmount,
  frenchDate,
  frenchFigure,
  frenchNumber,
  frenchPeriod,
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

const NNBSP = "\u202f";

test("a small amount, a loss and another currency read the French way", () => {
  assert.equal(frenchAmount(37_000), `37${NNBSP}000${NNBSP}€`);
  assert.equal(frenchAmount(-1_234_000_000), `−1,2${NNBSP}Md€`);
  assert.equal(frenchAmount(5e9, "CHF"), `5${NNBSP}Md${NNBSP}CHF`);
});

test("a number keeps its thousands apart", () => {
  assert.equal(frenchNumber(12300), `12${NNBSP}300`);
  assert.equal(frenchNumber(999), "999");
  assert.equal(frenchNumber(2.5), "2,5");
  assert.equal(frenchNumber(-1500), `−1${NNBSP}500`);
});

test("a figure reads as its measure's unit says", () => {
  assert.equal(
    frenchFigure({ measure: "revenue", amount: 3.2e8, currency: "EUR" }),
    `320${NNBSP}M€`,
  );
  assert.equal(
    frenchFigure({ measure: "revenue", amount: 7e9, currency: "USD" }),
    `7${NNBSP}Md$`,
  );
  assert.equal(
    frenchFigure({ measure: "employees", amount: 1200, currency: null }),
    `1${NNBSP}200`,
  );
  assert.equal(
    frenchFigure({ measure: "audience_share", amount: 18.4, currency: null }),
    `18,4${NNBSP}%`,
  );
});

test("a period reads as a year, a month, or the day accounts close", () => {
  assert.equal(frenchPeriod("2024"), "en 2024");
  assert.equal(frenchPeriod("2024-06"), "en juin 2024");
  assert.equal(frenchPeriod("2024-12-31"), "au 31 décembre 2024");
});
