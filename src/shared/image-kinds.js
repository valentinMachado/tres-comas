/**
 * The kinds of `image`, keyed by the code stored in `image.kind`, in the
 * order a node shows them when it has several. Fixed in code like the
 * categories (CLAUDE.md rule 7); the schema checks the same codes.
 *
 * - `property`: the Wikidata property whose Commons file it is; null for
 *   `article`, the main image of the entity's French Wikipedia article,
 *   taken only when it is free and on Commons, and only for an entity
 *   Wikidata gives no image of another kind (the crawl's fallback);
 * - `label`: French, the text people read in the credit;
 * - `fit`: how the map fills a disc with it: `cover` crops a photo to the
 *   disc, `contain` shows a logo whole on a light backdrop, and so an
 *   article's image, which may be either.
 *
 * @type {Readonly<Record<string, Readonly<{ property: string | null,
 *   label: string, fit: "cover" | "contain" }>>>}
 */
export const IMAGE_KINDS = Object.freeze({
  logo: Object.freeze({ property: "P154", label: "logo", fit: "contain" }),
  picture: Object.freeze({ property: "P18", label: "photo", fit: "cover" }),
  article: Object.freeze({
    property: null,
    label: "image de l'article Wikipédia",
    fit: "contain",
  }),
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
