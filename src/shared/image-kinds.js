/**
 * The kinds of `image`, keyed by the code stored in `image.kind`, each with
 * the Wikidata property whose Commons file it is. Fixed in code like the
 * categories (CLAUDE.md rule 7); the schema checks the same codes. The labels
 * are French, the text people read.
 *
 * @type {Readonly<Record<string, Readonly<{ property: string, label: string }>>>}
 */
export const IMAGE_KINDS = Object.freeze({
  logo: Object.freeze({ property: "P154", label: "logo" }),
  picture: Object.freeze({ property: "P18", label: "photo" }),
});

/**
 * Whether a code names one of the kinds of image.
 *
 * @param {unknown} code
 * @returns {boolean}
 */
export function isImageKind(code) {
  return typeof code === "string" && Object.hasOwn(IMAGE_KINDS, code);
}
