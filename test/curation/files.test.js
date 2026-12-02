import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  CURATION_DIR,
  edgeKey,
  isSourceUrl,
  readCuration,
  validateCuration,
  writeCurationFile,
} from "../../src/curation/files.js";

const SOURCE = "https://www.example.org/article";
const DAY = "2026-12-02";

let dir;
before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "ruissellement-curation-"));
});
after(async () => {
  await rm(dir, { recursive: true, force: true });
});

const empty = () => ({ fortunes: [], entities: [], edges: [], estimates: [] });

test("the repository's own curation is valid", async () => {
  assert.deepEqual(validateCuration(await readCuration(CURATION_DIR)), []);
});

test("a missing file reads as an empty list, a broken one names itself", async () => {
  assert.deepEqual(await readCuration(dir), empty());
  await writeFile(path.join(dir, "edges.json"), "[{");
  await assert.rejects(readCuration(dir), /curation\/edges\.json/);
  await rm(path.join(dir, "edges.json"));
});

test("a written file reads back the same", async () => {
  const fortunes = [
    { entity: "Q1", label: "Famille", source_url: SOURCE, checked_on: DAY },
  ];
  await writeCurationFile(dir, "fortunes", fortunes);
  assert.deepEqual((await readCuration(dir)).fortunes, fortunes);
  const text = await readFile(path.join(dir, "fortunes.json"), "utf8");
  assert.ok(text.endsWith("}\n]\n"));
  await rm(path.join(dir, "fortunes.json"));
});

test("a source is http(s) and not Wikidata", () => {
  assert.ok(isSourceUrl(SOURCE));
  assert.equal(isSourceUrl("https://www.wikidata.org/wiki/Q1"), false);
  assert.equal(isSourceUrl("ftp://example.org/"), false);
  assert.equal(isSourceUrl("le monde"), false);
});

test("a symmetric decision has one key whichever way it is written", () => {
  assert.equal(
    edgeKey({ from: "Q2", to: "Q1", kind: "spouse_of" }),
    edgeKey({ from: "Q1", to: "Q2", kind: "spouse_of" }),
  );
  assert.notEqual(
    edgeKey({ from: "Q2", to: "Q1", kind: "owns" }),
    edgeKey({ from: "Q1", to: "Q2", kind: "owns" }),
  );
});

test("every error is reported with where it is", () => {
  const errors = validateCuration({
    fortunes: [
      { entity: "Q1", label: "", source_url: SOURCE, checked_on: "2026" },
      { entity: "Q1", label: "Bis", source_url: SOURCE, checked_on: DAY },
    ],
    entities: [
      { ref: "famille-x", label: "X" },
      { ref: "Q3", category: "jeux" },
      { ref: "Q4", colour: "rouge" },
    ],
    edges: [
      {
        from: "Q1",
        to: "Q2",
        kind: "owns",
        status: "confirmed",
        checked_on: DAY,
      },
      { from: "Q1", to: "Q1", kind: "likes", status: "maybe", checked_on: DAY },
      {
        from: "Q1",
        to: "Q2",
        kind: "owns",
        status: "rejected",
        source_url: "https://www.wikidata.org/wiki/Q2",
        checked_on: DAY,
      },
    ],
    estimates: [],
  });
  assert.deepEqual(errors, [
    "fortunes.json[0].label: a text is expected",
    "fortunes.json[0].checked_on: YYYY-MM-DD is expected",
    "entities.json[1].category: a category code or null is expected",
    "entities.json[2].colour: unknown",
    "edges.json[1].kind: an edge kind is expected",
    "edges.json[1].status: confirmed or rejected is expected",
    "edges.json[2].source_url: an http(s) URL other than Wikidata is expected",
  ]);
});

test("once each entry is well formed, the entries are checked together", () => {
  const errors = validateCuration({
    fortunes: [
      { entity: "Q1", label: "Une", source_url: SOURCE, checked_on: DAY },
      { entity: "Q1", label: "Bis", source_url: SOURCE, checked_on: DAY },
    ],
    entities: [{ ref: "famille-x", label: "X" }],
    edges: [
      {
        from: "Q1",
        to: "Q2",
        kind: "owns",
        status: "confirmed",
        checked_on: DAY,
      },
      {
        from: "Q1",
        to: "Q1",
        kind: "owns",
        status: "rejected",
        checked_on: DAY,
      },
      {
        from: "Q2",
        to: "Q5",
        kind: "spouse_of",
        status: "rejected",
        checked_on: DAY,
      },
      {
        from: "Q5",
        to: "Q2",
        kind: "spouse_of",
        status: "rejected",
        checked_on: DAY,
      },
    ],
    estimates: [
      {
        fortune: "Q9",
        ranking: "challenges",
        year: 2026,
        source_url: SOURCE,
        checked_on: DAY,
      },
    ],
  });
  assert.deepEqual(errors, [
    "fortunes.json[1]: same as entry 0",
    "edges.json[3]: same as entry 2",
    "entities.json[0]: an entity without a QID needs a kind and a label",
    "edges.json[0]: a confirmed edge needs a source_url",
    "edges.json[1]: an edge joins two entities",
    "estimates.json[0].fortune: Q9 is not in fortunes.json",
  ]);
});

test("a list is expected in each file", () => {
  assert.deepEqual(validateCuration({ ...empty(), edges: {} }), [
    "edges.json: a list is expected",
  ]);
});

test("an entity may exclude its images by kind, each kind once", () => {
  const errors = validateCuration({
    ...empty(),
    entities: [
      { ref: "Q1", exclude_images: ["picture"] },
      { ref: "Q2", exclude_images: ["logo", "picture"] },
      { ref: "Q3", exclude_images: ["banner"] },
      { ref: "Q4", exclude_images: ["logo", "logo"] },
      { ref: "Q5", exclude_images: "logo" },
    ],
  });
  const expected =
    "a list of image kinds (logo, picture), each once is expected";
  assert.deepEqual(errors, [
    `entities.json[2].exclude_images: ${expected}`,
    `entities.json[3].exclude_images: ${expected}`,
    `entities.json[4].exclude_images: ${expected}`,
  ]);
});
