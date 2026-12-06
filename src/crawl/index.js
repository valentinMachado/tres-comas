import { mkdirSync } from "node:fs";
import path from "node:path";
import { DATABASE_FILE, imagesDirOf, openDatabase } from "../db/database.js";
import { readCuration } from "../curation/files.js";
import { importCuration } from "../curation/import.js";
import { createCommons } from "./commons.js";
import { runCrawl } from "./crawl.js";
import { createHttp } from "./http.js";
import { createWikidata } from "./wikidata.js";
import { createWikipedia } from "./wikipedia.js";

const importOnly = process.argv.includes("--import-only");
/** Wikimedia asks a client to name a contact: the project's repository. */
const userAgent =
  process.env.CRAWL_USER_AGENT ??
  "tres-comas-crawl/0.1 (https://github.com/valentinMachado/tres-comas)";

mkdirSync(path.dirname(DATABASE_FILE), { recursive: true });
const curation = await readCuration();
const db = openDatabase(DATABASE_FILE);
const http = createHttp({ userAgent });
try {
  const counts = importOnly
    ? importCuration(db, curation)
    : await runCrawl(
        db,
        {
          wikidata: createWikidata({ http }),
          commons: createCommons({ http }),
          wikipedia: createWikipedia({ http }),
        },
        curation,
        {
          imagesDir: imagesDirOf(DATABASE_FILE),
          log: (line) => console.log(line),
        },
      );
  console.log(
    `${DATABASE_FILE}: ${counts.fortunes} fortunes, ${counts.confirmed} confirmed and ${counts.rejected} rejected edges, ${counts.estimates} estimates, ${counts.figures.confirmed} confirmed and ${counts.figures.rejected} rejected figures`,
  );
} finally {
  db.close();
}
