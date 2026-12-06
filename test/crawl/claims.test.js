import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EDGE_PROPERTIES,
  edgesOf,
  figuresOf,
  identityOf,
  imagesOf,
  timeOf,
} from "../../src/crawl/claims.js";
import { isEdgeKind } from "../../src/shared/edge-kinds.js";
import { MEASURES } from "../../src/shared/measures.js";
import {
  entity,
  fileStatement,
  quantityStatement,
  statement,
  timeSnak,
} from "../helpers/wikidata.js";

test("every property maps to a known edge kind", () => {
  for (const { kind } of Object.values(EDGE_PROPERTIES)) {
    assert.ok(isEdgeKind(kind), kind);
  }
});

test("a time is cut at its precision", () => {
  assert.equal(timeOf(timeSnak("1984-05-12")), "1984-05-12");
  assert.equal(timeOf(timeSnak("1984-05-00", 10)), "1984-05");
  assert.equal(timeOf(timeSnak("1984-00-00", 9)), "1984");
  assert.equal(timeOf(timeSnak("1900-00-00", 7)), null, "a century is vague");
  assert.equal(timeOf({ snaktype: "somevalue" }), null);
  assert.equal(
    timeOf({
      snaktype: "value",
      datavalue: { value: { time: "-0044-03-15T00:00:00Z", precision: 11 } },
    }),
    null,
  );
});

test("a label for every language (mul) comes after French, before English", () => {
  const person = {
    id: "Q3",
    labels: { mul: { value: "Jean Dupont" }, en: { value: "John Dupont" } },
    claims: {},
  };
  assert.equal(identityOf(person).label, "Jean Dupont");
  person.labels.fr = { value: "Jean Dupond" };
  assert.equal(identityOf(person).label, "Jean Dupond");
});

test("an identity takes French, else English, else the QID", () => {
  const newspaper = entity("Q1", "Le Journal", {
    P31: [statement("Q999"), statement("Q11032")],
    P571: [{ ...statement("Q0"), mainsnak: timeSnak("1944-12-18") }],
  });
  newspaper.descriptions = { en: { value: "French daily" } };
  assert.deepEqual(identityOf(newspaper), {
    qid: "Q1",
    kind: "media",
    label: "Le Journal",
    description: "French daily",
    inception: "1944-12-18",
  });
  const bare = { id: "Q2", labels: {}, claims: {} };
  assert.equal(identityOf(bare).label, "Q2");
  assert.equal(identityOf(bare).kind, "other");
});

test("statements become edges in the direction their property says", () => {
  const subject = entity("Q1", "Sujet", {
    P127: [statement("Q10", { share: 0.475, start: "1989-01-01" })],
    P1830: [statement("Q11", { id: "Q1$a", end: "2001-06-30" })],
    P22: [statement("Q12")],
    P40: [statement("Q13")],
    P26: [statement("Q14")],
  });
  const edges = edgesOf(subject).map(({ from, to, kind }) => [from, kind, to]);
  assert.deepEqual(edges, [
    ["Q10", "owns", "Q1"],
    ["Q1", "owns", "Q11"],
    ["Q12", "parent_of", "Q1"],
    ["Q1", "parent_of", "Q13"],
    ["Q1", "spouse_of", "Q14"],
  ]);
  const [ownedBy, ownerOf] = edgesOf(subject);
  assert.equal(ownedBy.share_pct, 47.5);
  assert.equal(ownedBy.start_on, "1989-01-01");
  assert.equal(ownerOf.end_on, "2001-06-30");
  assert.equal(ownerOf.statement, "Q1$a");
});

test("deprecated, unknown and non-item values give no edge", () => {
  const subject = entity("Q1", "Sujet", {
    P127: [
      statement("Q10", { rank: "deprecated" }),
      { rank: "normal", mainsnak: { snaktype: "somevalue" } },
      {
        rank: "normal",
        mainsnak: { snaktype: "value", datavalue: { value: "x" } },
      },
      statement("Q1"),
    ],
  });
  assert.deepEqual(edgesOf(subject), []);
});

test("a share in percent is kept, one out of range dropped", () => {
  const share = (amount, unit) =>
    edgesOf(
      entity("Q1", "S", {
        P127: [
          {
            ...statement("Q2"),
            qualifiers: {
              P1107: [
                { snaktype: "value", datavalue: { value: { amount, unit } } },
              ],
            },
          },
        ],
      }),
    )[0].share_pct;
  assert.equal(share("+40", "http://www.wikidata.org/entity/Q11229"), 40);
  assert.equal(share("+1.5", "1"), null);
});

test("an entity's images: one per kind, the preferred statement first", () => {
  const images = imagesOf(
    entity("Q1", "Le Journal", {
      P154: [
        fileStatement("Ancien logo.svg"),
        fileStatement("Logo.svg", { rank: "preferred" }),
      ],
      P18: [
        fileStatement("Faux.jpg", { rank: "deprecated" }),
        { rank: "normal", mainsnak: { snaktype: "novalue" } },
        fileStatement("Siege.jpg"),
      ],
    }),
  );
  assert.deepEqual(images, [
    { kind: "logo", file: "Logo.svg" },
    { kind: "picture", file: "Siege.jpg" },
  ]);
  assert.deepEqual(imagesOf(entity("Q2", "Sans image")), []);
});

test("every measure with a property names a quantity property once", () => {
  const properties = Object.values(MEASURES)
    .map((measure) => measure.property)
    .filter(Boolean);
  assert.equal(new Set(properties).size, properties.length);
  for (const property of properties) assert.match(property, /^P\d+$/);
});

test("an entity's figures: the latest dated one of each measure, with its reference", () => {
  const figures = figuresOf(
    entity("Q1", "Le Groupe", {
      P2139: [
        quantityStatement(800e6, { at: "2022-01-01", id: "a" }),
        quantityStatement(900e6, {
          at: "2024-01-01",
          id: "b",
          reference: "https://example.org/rapport-2024.pdf",
        }),
        quantityStatement(950e6, { id: "undated" }),
        quantityStatement(990e6, { at: "2025-01-01", rank: "deprecated" }),
      ],
      P2295: [quantityStatement(-12e6, { at: "2023-12-31", precision: 11 })],
      P1128: [quantityStatement(4200, { unit: "1", at: "2024-01-01" })],
    }),
  );
  assert.deepEqual(figures, [
    {
      measure: "revenue",
      period: "2024",
      amount: 900e6,
      currency: "EUR",
      statement: "b",
      reference_url: "https://example.org/rapport-2024.pdf",
    },
    {
      measure: "net_income",
      period: "2023-12-31",
      amount: -12e6,
      currency: "EUR",
      statement: "stmt--12000000-2023-12-31",
      reference_url: null,
    },
    {
      measure: "employees",
      period: "2024",
      amount: 4200,
      currency: null,
      statement: "stmt-4200-2024-01-01",
      reference_url: null,
    },
  ]);
});

test("a preferred figure wins over a later one", () => {
  const [figure] = figuresOf(
    entity("Q1", "Le Groupe", {
      P2139: [
        quantityStatement(1e9, { at: "2025-01-01" }),
        quantityStatement(8e8, { at: "2023-01-01", rank: "preferred" }),
      ],
    }),
  );
  assert.equal(figure.period, "2023");
});

test("an amount in an unknown currency, or a count with a unit, is skipped", () => {
  const figures = figuresOf(
    entity("Q1", "Le Groupe", {
      P2139: [quantityStatement(1e9, { unit: "Q999999", at: "2024-01-01" })],
      P1128: [
        quantityStatement(10, { unit: "Q4916", at: "2024-01-01" }),
        quantityStatement(2.5, { unit: "1", at: "2024-01-01" }),
      ],
    }),
  );
  assert.deepEqual(figures, []);
});
