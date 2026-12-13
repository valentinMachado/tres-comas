import { DATABASE_FILE, openDatabase } from "../db/database.js";
import { readHints } from "./hints.js";
import { layOut } from "./lay.js";

/**
 * `npm run layout [-- <database>]`: lays the map out with
 * curation/layout.json's hints and stores the places in the database,
 * `data/tres-comas.sqlite` unless another file is named. No network. The
 * `map-layout` skill runs it once the curator is happy with the map.
 */

const file = process.argv[2] ?? DATABASE_FILE;
const hints = await readHints();
const db = openDatabase(file);
try {
  const started = performance.now();
  const { placed, unplaced } = layOut(db, hints);
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log(
    `${file}: ${placed} nodes placed, ${unplaced} fortunes without a line left off the map, in ${seconds} s`,
  );
} finally {
  db.close();
}
