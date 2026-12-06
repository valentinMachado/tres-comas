import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  NO_FILTERS,
  SITE,
  categoriesOf,
  frenchList,
  isOwned,
  litOf,
  pathOf,
  previewOf,
  refOfPath,
  searchNodes,
  strokesOf,
} from "../../src/shared/find.js";

/** A node as `/api/map` sends it, with what the search reads. */
const node = (ref, label, more = {}) => ({
  ref,
  label,
  category: null,
  fortune: false,
  fortunes: [],
  level: 1,
  r: 7,
  ...more,
});

test("a node's path holds its reference, encoded, and reads back", () => {
  assert.equal(pathOf("Q90"), "/e/Q90");
  assert.equal(pathOf("groupe é/x"), "/e/groupe%20%C3%A9%2Fx");
  assert.equal(refOfPath(pathOf("groupe é/x")), "groupe é/x");
  assert.equal(refOfPath("/e/Q90/"), "Q90");
  for (const other of ["/", "/e/", "/e/a/b", "/x/Q90", "/e/%E0%A4%A"]) {
    assert.equal(refOfPath(other), null, other);
  }
});

test("the search ignores accents and case, a name starting with it first", () => {
  const nodes = [
    node("Q1", "Les Échos"),
    node("Q2", "Échiquier"),
    node("Q3", "Le Point des échos", { r: 15 }),
    node("Q4", "Méchoui"),
    node("Q5", "Le Monde"),
  ];
  assert.deepEqual(
    searchNodes(nodes, "  ECH ").map((n) => n.ref),
    ["Q2", "Q3", "Q1", "Q4"],
  );
  assert.deepEqual(searchNodes(nodes, ""), []);
  assert.deepEqual(searchNodes(nodes, "zzz"), []);
  assert.equal(searchNodes(nodes, "e", { limit: 2 }).length, 2);
});

test("within a rank, the search puts fortunes, then the larger, first", () => {
  const nodes = [
    node("Q1", "Arnault Holding", { r: 4 }),
    node("Q2", "Arnault", { fortune: true, level: 0, r: 30 }),
    node("Q3", "Arnault Média", { r: 12 }),
  ];
  assert.deepEqual(
    searchNodes(nodes, "arn").map((n) => n.ref),
    ["Q2", "Q3", "Q1"],
  );
});

test("a search with the characters of a pattern finds them as typed", () => {
  const nodes = [node("Q1", "M6 (groupe)"), node("Q2", "Groupe M6")];
  assert.deepEqual(
    searchNodes(nodes, "(gr").map((n) => n.ref),
    ["Q1"],
  );
});

test("a French list joins its last item with « et »", () => {
  assert.equal(frenchList([]), "");
  assert.equal(frenchList(["A"]), "A");
  assert.equal(frenchList(["A", "B"]), "A et B");
  assert.equal(frenchList(["A", "B", "C"]), "A, B et C");
});

test("a node is owned when an ownership leads into it, never a board seat or a tie of family", () => {
  const edges = [
    { from: "Q1", to: "Q2", kind: "owns" },
    { from: "Q1", to: "Q3", kind: "board_of" },
    { from: "Q1", to: "Q4", kind: "parent_of" },
  ];
  assert.equal(isOwned("Q2", edges), true);
  assert.equal(isOwned("Q3", edges), false);
  assert.equal(isOwned("Q4", edges), false);
  assert.equal(isOwned("Q1", edges), false);
});

test("a node's preview asks who owns it, and names the fortunes whose map holds it", () => {
  const labels = new Map([
    ["Q1", "Personne Un"],
    ["Q4", "Personne Quatre"],
    ["Q5", "Personne Cinq"],
  ]);
  const labelOf = (ref) => labels.get(ref);
  const club = node("Q14", "Le Soir", { fortunes: ["Q4", "Q5"] });
  assert.deepEqual(previewOf(club, { labelOf, owned: true }), {
    heading: "Qui possède Le Soir ?",
    title: "Qui possède Le Soir ? · Tres Comas",
    description:
      "Le Soir, sur la carte de Personne Quatre et Personne Cinq : chaque lien avec sa source et la date de sa vérification.",
  });
  const fortune = node("Q1", "Personne Un", {
    fortune: true,
    fortunes: ["Q1"],
  });
  const asked = previewOf(fortune, { labelOf, owned: false });
  assert.equal(asked.heading, "Que possède Personne Un ?");
  assert.match(
    asked.description,
    /^Personne Un, sur la carte des milliardaires/,
  );
  const relative = node("Q18", "Fille Un", { fortunes: ["Q1"] });
  assert.equal(
    previewOf(relative, { labelOf, owned: false }).heading,
    "Fille Un",
  );
});

test("without a node, the preview is the site's, as index.html words it", () => {
  const preview = previewOf(null, {});
  assert.equal(preview.title, SITE.name);
  const html = readFileSync(
    new URL("../../public/index.html", import.meta.url),
    "utf8",
  );
  assert.ok(html.includes(`<title>${SITE.name}</title>`));
  assert.ok(html.includes(`content="${SITE.description}"`));
});

/** A small map: a fortune, a holding, two media, a relative. */
const nodes = [
  node("F", "Fortune", { fortune: true, level: 0 }),
  node("H", "Holding", { category: "holding" }),
  node("M1", "Média Un", { category: "media" }),
  node("M2", "Média Deux", { category: "media" }),
  node("K", "Fils", { category: "family" }),
];
const edges = [
  { from: "F", to: "H", kind: "owns", controls: true, sites: ["a.fr"] },
  { from: "H", to: "M1", kind: "owns", controls: true, sites: ["b.fr"] },
  { from: "F", to: "M2", kind: "owns", controls: false, sites: ["a.fr"] },
  { from: "F", to: "K", kind: "parent_of", controls: false, sites: ["b.fr"] },
];
const lit = (filters) => {
  const found = litOf(nodes, edges, { ...NO_FILTERS, ...filters });
  return found && { nodes: [...found.nodes].sort(), edges: found.edges.size };
};

test("no filter lights nothing apart", () => {
  assert.equal(lit({}), null);
});

test("a site lights its lines and their ends", () => {
  assert.deepEqual(lit({ site: "a.fr" }), {
    nodes: ["F", "H", "M2"],
    edges: 2,
  });
});

test("a category lights its nodes and the lines touching them", () => {
  assert.deepEqual(lit({ category: "media" }), {
    nodes: ["M1", "M2"],
    edges: 2,
  });
});

test("a kind of line lights its lines and their ends", () => {
  assert.deepEqual(lit({ stroke: "family" }), { nodes: ["F", "K"], edges: 1 });
  assert.deepEqual(lit({ stroke: "minority" }), {
    nodes: ["F", "M2"],
    edges: 1,
  });
});

test("filters together light only what every one of them lets through", () => {
  assert.deepEqual(lit({ category: "media", site: "b.fr" }), {
    nodes: ["M1"],
    edges: 1,
  });
  assert.deepEqual(lit({ category: "media", stroke: "family" }), {
    nodes: [],
    edges: 0,
  });
});

test("the filters offer the categories and kinds of line the map has, with counts", () => {
  assert.deepEqual(
    categoriesOf(nodes).map(({ code, count }) => [code, count]),
    [
      ["media", 2],
      ["family", 1],
      ["holding", 1],
    ],
  );
  assert.deepEqual(
    strokesOf(edges).map(({ code, count }) => [code, count]),
    [
      ["control", 2],
      ["minority", 1],
      ["family", 1],
    ],
  );
  assert.ok(categoriesOf(nodes).every(({ label }) => label.length > 0));
});
