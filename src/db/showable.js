/**
 * What may leave the database for a player's screen. Each rule is written
 * twice, as a test on a row and as the SQL `WHERE` condition that selects the
 * same rows; the tests hold the two to agreement, so a query and a check in
 * code never disagree on what is shown.
 */

import { FACT } from "../shared/sources.js";

/**
 * The SQL condition a row of a reviewed fact's table meets when it may be
 * shown: confirmed, with a source establishing the fact itself. It names
 * the table itself, so a query using it reads `FROM <table>` without an
 * alias.
 *
 * @param {"edge" | "figure"} table
 * @returns {string}
 */
function showableSql(table) {
  return `${table}.status = 'confirmed' AND EXISTS (
  SELECT 1 FROM source, json_each(source.establishes) AS established
  WHERE source.${table}_id = ${table}.id AND established.value = '${FACT}')`;
}

/** The SQL condition an `edge` row meets when it may be shown. */
export const SHOWABLE_EDGE_SQL = showableSql("edge");

/** The SQL condition a `figure` row meets when it may be shown. */
export const SHOWABLE_FIGURE_SQL = showableSql("figure");

/**
 * Whether a reviewed fact may be shown: confirmed by review, with a source
 * that establishes the fact itself, dated (CLAUDE.md rule 9). A candidate
 * from Wikidata, or a rejected one, never is. An edge and a figure follow
 * the same rule (`SHOWABLE_EDGE_SQL`, `SHOWABLE_FIGURE_SQL`).
 *
 * @param {{ status: string,
 *   sources: ReadonlyArray<import("../shared/sources.js").Source> }} fact
 * @returns {boolean}
 */
export function isShowableFact(fact) {
  return (
    fact.status === "confirmed" &&
    fact.sources.some((source) => source.establishes.includes(FACT))
  );
}

/** The SQL condition an `image` row meets when it may be served. */
export const SERVABLE_IMAGE_SQL = "license IS NOT NULL AND license <> ''";

/**
 * Whether an image may be served: only with its licence, which is shown with
 * it along with its author.
 *
 * @param {{ license?: string | null }} image
 * @returns {boolean}
 */
export function isServableImage(image) {
  return typeof image.license === "string" && image.license !== "";
}
