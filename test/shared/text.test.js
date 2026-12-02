import { test } from "node:test";
import assert from "node:assert/strict";
import { MASK, fold, redact } from "../../src/shared/text.js";

test("fold drops case and accents", () => {
  assert.equal(fold("Château Élysée"), "chateau elysee");
});

test("a name is masked whole, and its capitalised words alone", () => {
  assert.equal(
    redact("quotidien économique du groupe LVMH", ["LVMH"]),
    `quotidien économique du groupe ${MASK}`,
  );
  assert.equal(
    redact("fille de Bernard Arnault, chez Arnault depuis 2000", [
      "Bernard Arnault et sa famille",
    ]),
    `fille de ${MASK} ${MASK}, chez ${MASK} depuis 2000`,
  );
});

test("matching ignores accents and case, whole words only", () => {
  assert.equal(redact("filiale de BOLLORE", ["Bolloré"]), `filiale de ${MASK}`);
  assert.equal(redact("Les Échos", ["Les Echos"]), MASK);
  assert.equal(redact("Arnaultien", ["Arnault"]), "Arnaultien");
});

test("a capitalised word is masked where the text capitalises it", () => {
  assert.equal(
    redact("Le Soir, quotidien du soir", ["Le Soir"]),
    `${MASK}, quotidien du soir`,
  );
  assert.equal(redact("le soir venu", ["Grand Soir"]), "le soir venu");
});

test("a generic word of a name is not masked alone", () => {
  assert.equal(
    redact("Groupe de presse, Famille de cœur", [
      "Groupe Dupont",
      "Famille Martin",
    ]),
    "Groupe de presse, Famille de cœur",
  );
});
