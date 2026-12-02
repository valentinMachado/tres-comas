/**
 * Text as players read and type it: folded for comparison, and with names
 * masked where a shown text would give the answer away. Pure, so the server
 * masks what it sends and the page compares what a player types the same way.
 */

/** What replaces a masked name: an editor's cut, readable as one. */
export const MASK = "[…]";

/**
 * Words of a name too common to mask on their own: masking every « Groupe »
 * of a description would hide more than the answer.
 */
const GENERIC_WORDS = new Set(
  [
    "groupe",
    "famille",
    "holding",
    "société",
    "compagnie",
    "fondation",
    "collection",
    "domaine",
    "château",
    "maison",
    "club",
    "international",
    "france",
  ].map(fold),
);

/**
 * A text folded for comparison: lower case, without accents.
 *
 * @param {string} text
 * @returns {string}
 */
export function fold(text) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/**
 * A text with the given names masked: each name whole, and each of its
 * capitalised words of four letters or more (« Arnault » of « Bernard Arnault
 * et sa famille ») where the text capitalises it too, so a common word is
 * spared. Matching ignores accents and case, and whole words only.
 *
 * @param {string} text
 * @param {Iterable<string>} names
 * @returns {string}
 */
export function redact(text, names) {
  /** @type {Array<{ folded: string, capitalised: boolean }>} */
  const targets = [];
  for (const name of names) {
    targets.push({ folded: fold(name.trim()), capitalised: false });
    for (const word of name.match(/[\p{L}\p{N}'’-]+/gu) ?? []) {
      if (
        word.length >= 4 &&
        /^\p{Lu}/u.test(word) &&
        !GENERIC_WORDS.has(fold(word))
      ) {
        targets.push({ folded: fold(word), capitalised: true });
      }
    }
  }
  // Longest first, so a whole name is masked before its words are.
  targets.sort((a, b) => b.folded.length - a.folded.length);

  // Composed, an accented letter folds to one letter: positions agree.
  let result = text.normalize("NFC");
  for (const { folded, capitalised } of targets) {
    if (folded === "") continue;
    const foldedResult = fold(result);
    let out = "";
    let from = 0;
    for (
      let at = foldedResult.indexOf(folded);
      at !== -1;
      at = foldedResult.indexOf(folded, at + 1)
    ) {
      const end = at + folded.length;
      if (at < from) continue;
      if (!isBoundary(foldedResult, at - 1) || !isBoundary(foldedResult, end)) {
        continue;
      }
      if (capitalised && !/^\p{Lu}/u.test(result[at])) continue;
      out += result.slice(from, at) + MASK;
      from = end;
    }
    result = out + result.slice(from);
  }
  return result;
}

/**
 * Whether the character at `index` ends a word: outside the text, or not a
 * letter or a digit.
 *
 * @param {string} text
 * @param {number} index
 */
function isBoundary(text, index) {
  return (
    index < 0 || index >= text.length || !/[\p{L}\p{N}]/u.test(text[index])
  );
}
