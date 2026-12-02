import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { DATABASE_FILE, imagesDirOf, openDatabase } from "../db/database.js";
import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 3000);
const publicDir = fileURLToPath(new URL("../../public/", import.meta.url));
// Before the first crawl there is no database: the page is served without
// images, and the quiz answers 503.
const db = existsSync(DATABASE_FILE)
  ? openDatabase(DATABASE_FILE, { readOnly: true })
  : null;
if (!db) console.log(`${DATABASE_FILE} not found: no quiz, no images`);

createServer(
  createApp({ publicDir, db, imagesDir: imagesDirOf(DATABASE_FILE) }),
).listen(port, () => {
  console.log(`http://localhost:${port}/`);
});
