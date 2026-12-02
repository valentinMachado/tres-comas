import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { DATABASE_FILE, imagesDirOf } from "../db/database.js";

/** The archive's name, and the file beside it holding its SHA-256. */
export const ARCHIVE_NAME = "ruissellement-data.tar.gz";

/**
 * Packs a database and its images into one archive for the VM: the server
 * there only reads them (CLAUDE.md rule 5), so they are built here and
 * travel together. The archive holds `ruissellement.sqlite` and `images/`.
 *
 * The database is copied with `VACUUM INTO`, which writes one self-contained
 * file: the crawl keeps it in WAL mode, and the live file may still hold
 * pages in its `-wal` that a plain copy would lose.
 *
 * @param {string} databaseFile The database the crawl built.
 * @param {string} outDir Where the archive and its `.sha256` are written.
 * @returns {{ archive: string, sha256: string }}
 */
export function packData(databaseFile, outDir) {
  if (!existsSync(databaseFile)) {
    throw new Error(`${databaseFile} not found: run the crawl first`);
  }
  const staging = mkdtempSync(path.join(tmpdir(), "ruissellement-pack-"));
  try {
    const source = new DatabaseSync(databaseFile, { readOnly: true });
    try {
      source.exec(
        `VACUUM INTO '${path.join(staging, "ruissellement.sqlite").replaceAll("'", "''")}'`,
      );
    } finally {
      source.close();
    }
    const images = imagesDirOf(databaseFile);
    if (existsSync(images)) {
      cpSync(images, path.join(staging, "images"), { recursive: true });
    } else {
      mkdirSync(path.join(staging, "images"));
    }

    mkdirSync(outDir, { recursive: true });
    const archive = path.join(outDir, ARCHIVE_NAME);
    // Relative paths only, the staging folder as cwd: GNU tar takes a drive
    // letter for a remote host, and Windows' tar lacks GNU's flags.
    const built = `${staging}.tar.gz`;
    execFileSync("tar", ["-czf", `../${path.basename(built)}`, "."], {
      cwd: staging,
      stdio: "inherit",
    });
    copyFileSync(built, archive);
    rmSync(built);
    const sha256 = createHash("sha256")
      .update(readFileSync(archive))
      .digest("hex");
    writeFileSync(`${archive}.sha256`, `${sha256}  ${ARCHIVE_NAME}\n`);
    return { archive, sha256 };
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const outDir = process.argv[2] ?? path.dirname(DATABASE_FILE);
  const { archive, sha256 } = packData(DATABASE_FILE, outDir);
  console.log(`${archive}\nsha256 ${sha256}`);
}
