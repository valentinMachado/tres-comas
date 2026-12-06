import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { MIGRATIONS } from "./migrations.js";

/**
 * The database the crawl writes and the server reads, unless the `DATABASE`
 * environment variable names another file.
 */
export const DATABASE_FILE =
  process.env.DATABASE ??
  fileURLToPath(new URL("../../data/tres-comas.sqlite", import.meta.url));

/**
 * The folder of a database's images: `images/` next to the file, so a
 * database and its thumbnails travel together.
 *
 * @param {string} databaseFile
 * @returns {string}
 */
export function imagesDirOf(databaseFile) {
  return path.join(path.dirname(databaseFile), "images");
}

/** The schema version this code reads and writes: one per migration step. */
export const SCHEMA_VERSION = MIGRATIONS.length;

/**
 * Opens the SQLite file. Writable (the crawl), it is brought to the current
 * schema first; read-only (the server), it is refused unless it already is,
 * since the server never changes the file (CLAUDE.md rule 5).
 *
 * @param {string} file Path to the database, or `:memory:`.
 * @param {{ readOnly?: boolean }} [options]
 * @returns {DatabaseSync}
 */
export function openDatabase(file, { readOnly = false } = {}) {
  const db = new DatabaseSync(file, {
    readOnly,
    enableForeignKeyConstraints: true,
  });
  try {
    if (readOnly) {
      const version = schemaVersion(db);
      if (version !== SCHEMA_VERSION) {
        throw new Error(
          `${file} is at schema version ${version}, this code reads ${SCHEMA_VERSION}: run "npm run import" (no network) or the crawl to migrate it`,
        );
      }
    } else {
      // The crawl writes while the server reads: WAL lets both run at once.
      db.exec("PRAGMA journal_mode = WAL");
      migrate(db);
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

/**
 * Brings a database to the last schema version by running the steps it has
 * not had yet, each in one transaction with the version it reaches: a step
 * either fully lands or leaves the database as it was. Running it again on an
 * up-to-date database does nothing. Nothing is ever deleted to absorb a
 * change (CLAUDE.md rule 10).
 *
 * Foreign keys are off while the steps run, as SQLite requires for a table
 * rebuild, and each step is checked with `PRAGMA foreign_key_check` before
 * it commits.
 *
 * @param {DatabaseSync} db
 * @param {ReadonlyArray<string | ((db: DatabaseSync) => void)>} [steps] The
 *   schema's steps; another list only in the tests of this mechanism.
 * @returns {number} The version the database is at.
 */
export function migrate(db, steps = MIGRATIONS) {
  const from = schemaVersion(db);
  if (from > steps.length) {
    throw new Error(
      `the database is at schema version ${from}, newer than this code (${steps.length})`,
    );
  }
  if (from === steps.length) return from;

  const foreignKeys = db.prepare("PRAGMA foreign_keys").get().foreign_keys;
  db.exec("PRAGMA foreign_keys = OFF");
  try {
    for (let version = from + 1; version <= steps.length; version++) {
      const step = steps[version - 1];
      db.exec("BEGIN IMMEDIATE");
      try {
        if (typeof step === "function") step(db);
        else db.exec(step);
        const broken = db.prepare("PRAGMA foreign_key_check").all();
        if (broken.length > 0) {
          throw new Error(
            `schema step ${version} leaves ${broken.length} broken foreign key(s), first in ${broken[0].table}`,
          );
        }
        db.exec(`PRAGMA user_version = ${version}`);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }
  } finally {
    db.exec(`PRAGMA foreign_keys = ${foreignKeys ? "ON" : "OFF"}`);
  }
  return steps.length;
}

/**
 * The schema version a database is at, kept in SQLite's own `user_version`
 * header field: 0 for a new file.
 *
 * @param {DatabaseSync} db
 * @returns {number}
 */
export function schemaVersion(db) {
  return db.prepare("PRAGMA user_version").get().user_version;
}
