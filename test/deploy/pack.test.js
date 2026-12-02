import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ARCHIVE_NAME, packData } from "../../src/deploy/pack.js";
import { openDatabase } from "../../src/db/database.js";

let dir;

before(() => {
  dir = mkdtempSync(path.join(tmpdir(), "ruissellement-test-"));
});

after(() => rmSync(dir, { recursive: true, force: true }));

test("packData archives the database, WAL pages included, with its images and its hash", () => {
  const file = path.join(dir, "src", "ruissellement.sqlite");
  mkdirSync(path.join(dir, "src", "images"), { recursive: true });
  writeFileSync(path.join(dir, "src", "images", "a.jpg"), "jpeg");
  // Left open: its last write is still in the -wal, as after a crawl.
  const db = openDatabase(file);
  db.exec("CREATE TABLE probe (n INTEGER); INSERT INTO probe VALUES (42)");

  const out = path.join(dir, "out");
  const { archive, sha256 } = packData(file, out);
  db.close();

  assert.equal(archive, path.join(out, ARCHIVE_NAME));
  const bytes = readFileSync(archive);
  assert.equal(sha256, createHash("sha256").update(bytes).digest("hex"));
  assert.equal(
    readFileSync(`${archive}.sha256`, "utf8"),
    `${sha256}  ${ARCHIVE_NAME}\n`,
  );

  const unpacked = path.join(dir, "unpacked");
  mkdirSync(unpacked);
  execFileSync("tar", ["-xzf", path.relative(unpacked, archive)], {
    cwd: unpacked,
  });
  assert.equal(
    readFileSync(path.join(unpacked, "images", "a.jpg"), "utf8"),
    "jpeg",
  );
  const copy = openDatabase(path.join(unpacked, "ruissellement.sqlite"), {
    readOnly: true,
  });
  assert.equal(copy.prepare("SELECT n FROM probe").get().n, 42);
  copy.close();
});

test("packData refuses a missing database", () => {
  assert.throws(
    () => packData(path.join(dir, "nope.sqlite"), dir),
    /run the crawl first/,
  );
  assert.equal(existsSync(path.join(dir, ARCHIVE_NAME)), false);
});
