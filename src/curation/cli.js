/**
 * `npm run review`: the interactive review. `--fortune <ref>` keeps the
 * candidates leading up to one fortune; `--json` prints them instead, without
 * asking anything or writing anything (`candidatesReport`), for the
 * `populate` skill. Run it as `npm run --silent review -- --json` so npm's
 * banner does not precede the JSON.
 */

import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { DATABASE_FILE, openDatabase } from "../db/database.js";
import { candidatesReport } from "./candidates.js";
import { CURATION_DIR, readCuration } from "./files.js";
import { review } from "./review.js";

const { values } = parseArgs({
  options: {
    json: { type: "boolean", default: false },
    fortune: { type: "string" },
  },
});
const options = { fortune: values.fortune ?? null };

if (values.json) {
  const db = openDatabase(DATABASE_FILE, { readOnly: true });
  try {
    const report = candidatesReport(db, await readCuration(), options);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    db.close();
  }
} else {
  const lines = createInterface({ input: stdin, output: stdout });
  const db = openDatabase(DATABASE_FILE);
  try {
    await review(
      db,
      CURATION_DIR,
      {
        ask: (question) => lines.question(question),
        print: (line) => console.log(line),
        today: () => new Date().toLocaleDateString("sv-SE"),
      },
      options,
    );
  } finally {
    lines.close();
    db.close();
  }
}
