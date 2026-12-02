import { mkdirSync } from "node:fs";
import path from "node:path";
import { DATABASE_FILE, openDatabase } from "../db/database.js";
import { readCuration } from "../curation/files.js";
import { importCuration } from "../curation/import.js";
import { runCrawl } from "./crawl.js";
import { createWikidata } from "./wikidata.js";

const importOnly = process.argv.includes("--import-only");
const userAgent =
  process.env.CRAWL_USER_AGENT ?? "les-sources-du-ruissellement-crawl/0.1";

mkdirSync(path.dirname(DATABASE_FILE), { recursive: true });
const curation = await readCuration();
const db = openDatabase(DATABASE_FILE);
try {
  const counts = importOnly
    ? importCuration(db, curation)
    : await runCrawl(db, createWikidata({ userAgent }), curation, {
        log: (line) => console.log(line),
      });
  console.log(
    `${DATABASE_FILE}: ${counts.fortunes} fortunes, ${counts.confirmed} confirmed and ${counts.rejected} rejected edges, ${counts.estimates} estimates`,
  );
} finally {
  db.close();
}
