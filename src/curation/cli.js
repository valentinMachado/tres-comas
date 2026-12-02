import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { DATABASE_FILE, openDatabase } from "../db/database.js";
import { CURATION_DIR } from "./files.js";
import { review } from "./review.js";

const lines = createInterface({ input: stdin, output: stdout });
const db = openDatabase(DATABASE_FILE);
try {
  await review(db, CURATION_DIR, {
    ask: (question) => lines.question(question),
    print: (line) => console.log(line),
    today: () => new Date().toLocaleDateString("sv-SE"),
  });
} finally {
  lines.close();
  db.close();
}
