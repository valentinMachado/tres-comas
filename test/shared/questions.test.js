import { test } from "node:test";
import assert from "node:assert/strict";
import { IMAGE_KINDS } from "../../src/shared/image-kinds.js";
import { CLUES, GUESSES, isClue, isGuess } from "../../src/shared/questions.js";

test("every guess has a French label", () => {
  for (const [code, guess] of Object.entries(GUESSES)) {
    assert.ok(isGuess(code));
    assert.equal(typeof guess.label, "string");
  }
  assert.equal(isGuess("toString"), false);
});

test("a clue shows known fields, and needs only what it shows", () => {
  const fields = new Set(["label", "description", ...Object.keys(IMAGE_KINDS)]);
  for (const [code, clue] of Object.entries(CLUES)) {
    assert.ok(isClue(code));
    assert.equal(typeof clue.label, "string");
    assert.ok(clue.shows.length > 0, code);
    for (const field of clue.shows) assert.ok(fields.has(field), field);
    for (const field of clue.needs)
      assert.ok(clue.shows.includes(field), field);
  }
  assert.equal(isClue("sound"), false);
});
