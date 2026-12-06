import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  CURATION_DIR,
  curationJson,
  edgeKey,
  isSourceUrl,
  readCuration,
  validateCuration,
  writeCurationFile,
} from "../../src/curation/files.js";

const SOURCE = "https://www.example.org/article";
const DAY = "2026-12-02";

/**
 * A source of the test, establishing the fact and the given fields.
 *
 * @param {...string} fields
 */
const source = (...fields) => ({
  url: SOURCE,
  checked_on: DAY,
  establishes: ["fact", ...fields],
});

let dir;
before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "tres-comas-curation-"));
});
after(async () => {
  await rm(dir, { recursive: true, force: true });
});

const empty = () => ({
  fortunes: [],
  entities: [],
  edges: [],
  estimates: [],
  figures: [],
});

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
  const fortunes = [{ entity: "Q1", label: "Famille", sources: [source()] }];
  await writeCurationFile(dir, "fortunes", fortunes);
  assert.deepEqual((await readCuration(dir)).fortunes, fortunes);
  const text = await readFile(path.join(dir, "fortunes.json"), "utf8");
  assert.ok(text.endsWith("}\n]\n"));
  await rm(path.join(dir, "fortunes.json"));
});

test("a written file is laid out as Prettier lays it out", () => {
  const long = Array.from({ length: 12 }, (_, i) => `field_number_${i}`);
  assert.equal(
    curationJson([{ establishes: ["fact", "share_pct"], long, empty: [] }]),
    [
      "[",
      "  {",
      '    "establishes": ["fact", "share_pct"],',
      '    "long": [',
      ...long.map(
        (name, i) => `      "${name}"${i < long.length - 1 ? "," : ""}`,
      ),
      "    ],",
      '    "empty": []',
      "  }",
      "]",
      "",
    ].join("\n"),
  );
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
    figures: [],
    fortunes: [
      {
        entity: "Q1",
        label: "",
        sources: [{ url: SOURCE, checked_on: "2026", establishes: [] }],
      },
      { entity: "Q1", label: "Bis", sources: [source()] },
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
        status: "confirmed",
        sources: [
          { url: "https://www.wikidata.org/wiki/Q2", checked_on: DAY },
          "Le Monde",
        ],
      },
    ],
    estimates: [],
  });
  assert.deepEqual(errors, [
    "fortunes.json[0].label: a text is expected",
    "fortunes.json[0].sources[0].checked_on: YYYY-MM-DD is expected",
    "fortunes.json[0].sources[0].establishes: a list of what it establishes, each once is expected",
    "entities.json[1].category: a category code or null is expected",
    "entities.json[2].colour: unknown",
    "edges.json[1].kind: an edge kind is expected",
    "edges.json[1].status: confirmed or rejected is expected",
    "edges.json[2].sources[0].url: an http(s) URL other than Wikidata is expected",
    "edges.json[2].sources[0].establishes: missing",
    "edges.json[2].sources[1]: an object is expected",
  ]);
});

test("once each entry is well formed, the entries are checked together", () => {
  const errors = validateCuration({
    figures: [],
    fortunes: [
      { entity: "Q1", label: "Une", sources: [source()] },
      { entity: "Q1", label: "Bis", sources: [source()] },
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
        sources: [source()],
      },
    ],
  });
  assert.deepEqual(errors, [
    "fortunes.json[1]: same as entry 0",
    "edges.json[3]: same as entry 2",
    "entities.json[0]: an entity without a QID needs a kind and a label",
    "edges.json[0]: a confirmed edge needs sources",
    "edges.json[0].checked_on: a confirmed edge dates each source instead",
    "edges.json[1]: an edge joins two entities",
    "estimates.json[0].fortune: Q9 is not in fortunes.json",
  ]);
});

test("the sources establish what the entry states, and only that", () => {
  const owns = (to, fields, sources) => ({
    from: "Q1",
    to,
    kind: "owns",
    status: "confirmed",
    ...fields,
    sources,
  });
  const errors = validateCuration({
    figures: [],
    ...empty(),
    fortunes: [{ entity: "Q1", label: "Une", sources: [] }],
    edges: [
      // The share by a second source: valid.
      owns("Q10", { controls: true, share_pct: 42 }, [
        source("controls"),
        { ...source(), establishes: ["share_pct"] },
      ]),
      // No source of the fact; one of control the entry does not state.
      owns("Q11", { share_pct: 10, start_on: "2001" }, [
        { ...source(), establishes: ["share_pct", "start_on"] },
        { ...source(), establishes: ["controls"] },
      ]),
      // A field the entry does not state, a name that is no field.
      owns("Q12", {}, [source("share_pct", "owner")]),
      {
        from: "Q1",
        to: "Q3",
        kind: "owns",
        status: "rejected",
        checked_on: DAY,
        sources: [source()],
      },
      { from: "Q1", to: "Q4", kind: "owns", status: "rejected" },
    ],
    estimates: [
      {
        fortune: "Q1",
        ranking: "forbes",
        year: 2026,
        amount_usd: 7,
        sources: [source()],
      },
    ],
  });
  assert.deepEqual(errors, [
    "edges.json[3].sources: a rejected edge needs no source",
    "edges.json[4]: a rejected edge needs a checked_on",
    "fortunes.json[0].sources: at least one source is expected",
    "edges.json[1].sources[1].establishes: controls is not stated by the entry",
    "edges.json[1].sources: none establishes the fact",
    "edges.json[2].sources[0].establishes: share_pct is not stated by the entry",
    "edges.json[2].sources[0].establishes: owner is not one of fact, controls, share_pct, start_on, end_on, price_amount",
    "estimates.json[0].amount_usd: no source establishes it",
  ]);
});

test("a list is expected in each file", () => {
  assert.deepEqual(validateCuration({ ...empty(), edges: {} }), [
    "edges.json: a list is expected",
  ]);
});

test("an entity may exclude its images by kind, each kind once", () => {
  const errors = validateCuration({
    figures: [],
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
    "a list of image kinds (logo, picture, article), each once is expected";
  assert.deepEqual(errors, [
    `entities.json[2].exclude_images: ${expected}`,
    `entities.json[3].exclude_images: ${expected}`,
    `entities.json[4].exclude_images: ${expected}`,
  ]);
});

test("a figure states an amount that fits its measure, a price its currency", () => {
  const figure = (fields) => ({
    entity: "Q2",
    measure: "revenue",
    period: "2024",
    status: "confirmed",
    amount: 9e8,
    currency: "EUR",
    sources: [source()],
    ...fields,
  });
  const checked = validateCuration({
    ...empty(),
    edges: [
      {
        from: "Q1",
        to: "Q2",
        kind: "owns",
        status: "confirmed",
        price_amount: 50_000_000,
        sources: [source("price_amount")],
      },
      {
        from: "Q1",
        to: "Q3",
        kind: "board_of",
        status: "confirmed",
        price_amount: 1,
        price_currency: "EUR",
        sources: [source("price_amount")],
      },
      {
        from: "Q1",
        to: "Q4",
        kind: "owns",
        status: "confirmed",
        price_amount: 2,
        price_currency: "EUR",
        sources: [source()],
      },
    ],
    figures: [
      figure({}),
      // A rejection carrying what only a confirmation states.
      figure({ period: "2024", status: "rejected", checked_on: DAY }),
      figure({ period: "2023", amount: undefined }),
      figure({ period: "2022", currency: undefined }),
      figure({ measure: "employees", amount: 12.5, currency: undefined }),
      figure({ measure: "audience_share", amount: 3, currency: "EUR" }),
      figure({
        measure: "audience_share",
        period: "2023",
        amount: 120,
        currency: undefined,
      }),
      figure({
        measure: "equity",
        status: "rejected",
        sources: undefined,
        checked_on: DAY,
      }),
    ].map((entry) => JSON.parse(JSON.stringify(entry))),
  });
  assert.deepEqual(checked, [
    "figures.json[1]: same as entry 0",
    "edges.json[0]: a price needs both price_amount and price_currency",
    "edges.json[1].price_amount: only an ownership has a price",
    "figures.json[1].sources: a rejected figure needs no source",
    "figures.json[1]: a rejected figure states no amount",
    "figures.json[2].amount: a confirmed figure states its amount",
    "figures.json[3].currency: revenue is an amount of money",
    "figures.json[4].amount: 12.5 does not fit employees (count)",
    "figures.json[5].currency: audience_share has no currency",
    "figures.json[6].amount: 120 does not fit audience_share (percent)",
    "figures.json[7]: a rejected figure states no amount",
    "edges.json[2].price_amount: no source establishes it",
  ]);
});
