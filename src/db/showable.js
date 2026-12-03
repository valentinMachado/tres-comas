/**
 * What may leave the database for a player's screen. Each rule is written
 * twice, as a test on a row and as the SQL `WHERE` condition that selects the
 * same rows; the tests hold the two to agreement, so a query and a check in
 * code never disagree on what is shown.
 */

import { FACT } from "../shared/sources.js";

/**
 * The SQL condition an `edge` row meets when it may be shown. It names the
 * table `edge` itself, so a query using it reads `FROM edge` without an
 * alias.
 */
export const SHOWABLE_EDGE_SQL = `edge.status = 'confirmed' AND EXISTS (
  SELECT 1 FROM source, json_each(source.establishes) AS established
  WHERE source.edge_id = edge.id AND established.value = '${FACT}')`;

/**
 * Whether an edge may be shown: confirmed by review, with a source that
 * establishes the fact itself, dated (CLAUDE.md rule 9). A candidate from
 * Wikidata, or a rejected edge, never is.
 *
 * @param {{ status: string,
 *   sources: ReadonlyArray<import("../shared/sources.js").Source> }} edge
 * @returns {boolean}
 */
export function isShowableEdge(edge) {
  return (
    edge.status === "confirmed" &&
    edge.sources.some((source) => source.establishes.includes(FACT))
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
