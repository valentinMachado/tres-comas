import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  HINTS_FILE,
  readHints,
  validateHints,
} from "../../src/layout/hints.js";

const folder = mkdtempSync(path.join(tmpdir(), "tres-comas-hints-"));
after(() => rmSync(folder, { recursive: true, force: true }));

test("well-formed hints have no error", () => {
  assert.deepEqual(
    validateHints({
      order: ["Q1", "famille-x"],
      nudges: [{ ref: "Q2", dx: 10, dy: -4.5, why: "dégage un trait" }],
    }),
    [],
  );
  assert.deepEqual(validateHints({}), []);
});

test("ill-formed hints say what is wrong", () => {
  assert.equal(validateHints([]).length, 1);
  assert.equal(validateHints({ sides: {} }).length, 1);
  assert.equal(validateHints({ order: ["Q1", "Q1"] }).length, 1);
  assert.equal(validateHints({ order: [3] }).length, 1);
  assert.equal(validateHints({ nudges: [{ ref: "Q1", dx: 1 }] }).length, 1);
  assert.equal(
    validateHints({ nudges: [{ ref: "Q1", dx: 1, dy: 2, by: "x" }] }).length,
    1,
  );
});

test("a folder without the file has no hint", async () => {
  assert.deepEqual(await readHints(folder), {});
});

test("the file is read, and refused when ill-formed", async () => {
  writeFileSync(path.join(folder, HINTS_FILE), '{ "order": ["Q1"] }');
  assert.deepEqual(await readHints(folder), { order: ["Q1"] });
  writeFileSync(path.join(folder, HINTS_FILE), '{ "order": "Q1" }');
  await assert.rejects(readHints(folder), /order is a list/);
});
