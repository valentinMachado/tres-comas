import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CATEGORIES,
  isPossessionCategory,
} from "../../src/shared/categories.js";
import {
  CATEGORY_LINES,
  COMMON_LINES,
  OUTCOMES,
  STREAK_LINES,
  VERDICTS,
  factsOf,
  fill,
  hostLines,
  verdictOf,
} from "../../src/shared/host.js";

const FACTS = ["possession", "fortune", "since"];

/** An answer as `/api/answer` gives it, with only what the host reads. */
const answer = (chain) => ({
  possession: { label: "Le Quotidien" },
  fortune: { label: "Personne Un et sa famille" },
  chain,
});

test("every category the quiz asks has lines for every outcome", () => {
  assert.deepEqual(
    Object.keys(CATEGORY_LINES).sort(),
    Object.keys(CATEGORIES).filter(isPossessionCategory).sort(),
  );
  for (const [category, byOutcome] of Object.entries(CATEGORY_LINES)) {
    assert.deepEqual(Object.keys(byOutcome).sort(), [...OUTCOMES].sort());
    for (const outcome of OUTCOMES) {
      assert.ok(byOutcome[outcome].length > 0, `${category} ${outcome}`);
    }
  }
  assert.deepEqual(Object.keys(COMMON_LINES).sort(), [...OUTCOMES].sort());
});

test("a line names only the facts an answer gives", () => {
  const templates = [
    ...Object.values(COMMON_LINES).flat(),
    ...Object.values(CATEGORY_LINES).flatMap((o) => Object.values(o).flat()),
  ];
  for (const template of templates) {
    for (const [, name] of template.matchAll(/\{(\w*)\}/g)) {
      assert.ok(FACTS.includes(name), `${name} in « ${template} »`);
    }
  }
});

test("since is the fortune's own date: only a direct ownership gives it", () => {
  assert.deepEqual(factsOf(answer([{ kind: "owns", start_on: "2007-05" }])), {
    possession: "Le Quotidien",
    fortune: "Personne Un et sa famille",
    since: "mai 2007",
  });
  const through = [
    { kind: "owns", start_on: "2007" },
    { kind: "owns", start_on: "1989" },
  ];
  assert.equal(factsOf(answer(through)).since, null);
  assert.equal(factsOf(answer([{ kind: "owns", start_on: null }])).since, null);
  assert.equal(
    factsOf(answer([{ kind: "parent_of", start_on: "1990" }])).since,
    null,
  );
});

test("a template is filled, or refused when a fact is missing", () => {
  const facts = { possession: "A", fortune: "B", since: null };
  assert.equal(fill("{possession} est à {fortune}.", facts), "A est à B.");
  assert.equal(fill("depuis {since}", facts), null);
});

test("the host says one line, never one missing a fact, and the streak's", () => {
  const facts = { possession: "A", fortune: "B", since: null };
  for (const category of Object.keys(CATEGORIES).filter(isPossessionCategory)) {
    for (const outcome of OUTCOMES) {
      for (const draw of [0, 0.5, 0.999]) {
        const lines = hostLines(
          { outcome, category, facts, streak: 1 },
          () => draw,
        );
        assert.equal(lines.length, 1);
        assert.doesNotMatch(lines[0], /[{}]/);
      }
    }
  }
  const right = (streak) =>
    hostLines({ outcome: "right", category: "media", facts, streak });
  assert.deepEqual(right(3).slice(1), [STREAK_LINES[3]]);
  assert.equal(right(4).length, 1);
  assert.equal(
    hostLines({ outcome: "wrong", category: "media", facts, streak: 0 }).length,
    1,
  );
});

test("the verdict follows the share of right answers", () => {
  assert.equal(verdictOf(10, 10), VERDICTS[0].line);
  assert.equal(verdictOf(7, 10), VERDICTS[1].line);
  assert.equal(verdictOf(4, 10), VERDICTS[2].line);
  assert.equal(verdictOf(1, 10), VERDICTS[3].line);
  assert.equal(verdictOf(0, 10), VERDICTS[4].line);
  assert.equal(verdictOf(0, 0), VERDICTS[4].line);
});
