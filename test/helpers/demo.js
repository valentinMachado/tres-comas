import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { createApp } from "../../src/server/app.js";
import { quizDatabase } from "./quiz.js";

/**
 * `npm run demo`: the page served over the tests' database (`quizDatabase`),
 * in memory, to try the screens before a real crawl has filled
 * `data/`. Not real facts: « Personne Un » and its holdings are test data.
 * Its thumbnails have no file, so no image shows.
 */

const port = Number(process.env.PORT ?? 3000);
const publicDir = fileURLToPath(new URL("../../public/", import.meta.url));

createServer(createApp({ publicDir, db: quizDatabase() })).listen(port, () => {
  console.log(`http://localhost:${port}/ (test data, not real facts)`);
});
