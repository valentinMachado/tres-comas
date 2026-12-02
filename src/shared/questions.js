/**
 * What a player can choose before a game, beside the categories
 * (`CATEGORIES`) and the fortunes: which way the question goes, and what of a
 * possession it shows. Fixed tables keyed by code (CLAUDE.md rule 7), read by
 * the server to draw a question and by the page to offer the choice; the
 * labels are French, the text the players see.
 */

/**
 * Which way a question goes: what is guessed.
 *
 * - `fortune`: a possession is shown, the player picks whose it is among
 *   fortunes.
 * - `possession`: a fortune is shown, the player picks which of the
 *   possessions is theirs.
 *
 * @type {Readonly<Record<string, Readonly<{ label: string }>>>}
 */
export const GUESSES = Object.freeze({
  fortune: Object.freeze({ label: "À qui est-ce ?" }),
  possession: Object.freeze({ label: "Qu'est-ce qui est à eux ?" }),
});

/**
 * What of a possession a question shows, the clue it is guessed with.
 * `shows` lists the fields sent to the page (any of `label`, `description`,
 * and the image kinds of `IMAGE_KINDS`); `needs` those a possession must have
 * to be shown with this clue, beside having at least one field to show. A
 * field not shown is not sent: the name of a possession guessed by its logo
 * is learnt with the answer, and so is a name that gives its owner away
 * (`src/server/quiz.js`), which `all` then does without.
 *
 * @type {Readonly<Record<string, Readonly<{ label: string,
 *   shows: ReadonlyArray<string>, needs: ReadonlyArray<string> }>>>}
 */
export const CLUES = Object.freeze({
  all: Object.freeze({
    label: "Tout",
    shows: Object.freeze(["label", "description", "logo", "picture"]),
    needs: Object.freeze([]),
  }),
  label: Object.freeze({
    label: "Le nom",
    shows: Object.freeze(["label"]),
    needs: Object.freeze(["label"]),
  }),
  description: Object.freeze({
    label: "La description",
    shows: Object.freeze(["description"]),
    needs: Object.freeze(["description"]),
  }),
  logo: Object.freeze({
    label: "Le logo",
    shows: Object.freeze(["logo"]),
    needs: Object.freeze(["logo"]),
  }),
  picture: Object.freeze({
    label: "La photo",
    shows: Object.freeze(["picture"]),
    needs: Object.freeze(["picture"]),
  }),
});

/**
 * Whether a code names one of the ways a question goes.
 *
 * @param {unknown} code
 * @returns {boolean}
 */
export function isGuess(code) {
  return typeof code === "string" && Object.hasOwn(GUESSES, code);
}

/**
 * Whether a code names one of the clues.
 *
 * @param {unknown} code
 * @returns {boolean}
 */
export function isClue(code) {
  return typeof code === "string" && Object.hasOwn(CLUES, code);
}
