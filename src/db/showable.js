/**
 * What may leave the database for a player's screen. Each rule is written
 * twice, as a test on a row and as the SQL `WHERE` condition that selects the
 * same rows; the tests hold the two to agreement, so a query and a check in
 * code never disagree on what is shown.
 */

/**
 * The SQL condition an `edge` row meets when it may be shown, on the table's
 * own column names (qualify them with an alias in a join: `e.status`…).
 */
export const SHOWABLE_EDGE_SQL =
  "status = 'confirmed' AND source_url IS NOT NULL AND source_url <> '' AND checked_on IS NOT NULL";

/**
 * Whether an edge may be shown: confirmed by review, with a source and the
 * date it was checked (CLAUDE.md rule 9). A candidate from Wikidata, or a
 * rejected edge, never is.
 *
 * @param {{ status: string, source_url?: string | null,
 *   checked_on?: string | null }} edge
 * @returns {boolean}
 */
export function isShowableEdge(edge) {
  return (
    edge.status === "confirmed" &&
    typeof edge.source_url === "string" &&
    edge.source_url !== "" &&
    edge.checked_on != null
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
