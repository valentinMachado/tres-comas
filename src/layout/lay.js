import { createMapReader } from "../server/map.js";
import { layoutMap } from "../shared/layout.js";

/**
 * Lays the map out and stores the places (`npm run layout`): the graph the
 * server would send, laid out with the curator's hints (`layoutMap`), every
 * place written to the `place` table in one transaction, the old ones
 * replaced. The server then only reads them (CLAUDE.md rule 5).
 *
 * @param {import("node:sqlite").DatabaseSync} db Opened for writing.
 * @param {import("../shared/layout.js").LayoutHints} [hints]
 * @returns {{ placed: number, unplaced: number }} How many nodes have a
 *   place, and how many the map does not draw (a fortune with no line).
 */
export function layOut(db, hints = {}) {
  const { nodes, edges, idOf } = createMapReader(db)();
  const places = layoutMap(
    nodes.map(({ ref, r, fortune, fortunes }) => ({
      id: ref,
      r,
      fortune,
      fortunes,
    })),
    edges,
    { hints },
  );
  const insert = db.prepare(
    "INSERT INTO place (entity_id, x, y) VALUES (?, ?, ?)",
  );
  db.exec("BEGIN");
  try {
    db.exec("DELETE FROM place");
    for (const [ref, { x, y }] of places) insert.run(idOf.get(ref), x, y);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return { placed: places.size, unplaced: nodes.length - places.size };
}
