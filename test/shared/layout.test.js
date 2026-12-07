import { test } from "node:test";
import assert from "node:assert/strict";
import { layoutMap } from "../../src/shared/layout.js";

/**
 * Two fortunes F and G sharing P, each with a chain of its own, and a
 * fortune L with a member.
 */
const NODES = [
  { id: "F", r: 30, fortune: true, fortunes: ["F"] },
  { id: "G", r: 20, fortune: true, fortunes: ["G"] },
  { id: "L", r: 16, fortune: true, fortunes: ["L"] },
  { id: "P", r: 7, fortune: false, fortunes: ["F", "G"] },
  ...["F1", "F2", "F3"].map((id) => ({
    id,
    r: 7,
    fortune: false,
    fortunes: ["F"],
  })),
  { id: "G1", r: 4, fortune: false, fortunes: ["G"] },
  { id: "L1", r: 7, fortune: false, fortunes: ["L"] },
];
const EDGES = [
  { from: "F", to: "F1", kind: "owns", controls: true },
  { from: "F1", to: "F2", kind: "owns", controls: true },
  { from: "F1", to: "F3", kind: "owns", controls: false },
  { from: "F2", to: "P", kind: "owns", controls: true },
  { from: "G", to: "G1", kind: "owns", controls: true },
  { from: "G1", to: "P", kind: "owns", controls: false },
  { from: "L", to: "L1", kind: "member_of" },
  { from: "L1", to: "nowhere", kind: "owns" },
];

const gap = (places, a, b) =>
  Math.hypot(
    places.get(a).x - places.get(b).x,
    places.get(a).y - places.get(b).y,
  );
const radius = (places, id) => Math.hypot(places.get(id).x, places.get(id).y);
const angle = (places, id) => Math.atan2(places.get(id).y, places.get(id).x);

/** A fortune and a tree under it: `width` holdings, each owning `leaves`. */
function constellation(name, width, leaves) {
  const nodes = [{ id: name, r: 20, fortune: true, fortunes: [name] }];
  const edges = [];
  for (let i = 0; i < width; i++) {
    const hub = `${name}${i}`;
    nodes.push({ id: hub, r: 10, fortune: false, fortunes: [name] });
    edges.push({ from: name, to: hub, kind: "owns", controls: true });
    for (let j = 0; j < leaves; j++) {
      const leaf = `${hub}.${j}`;
      nodes.push({ id: leaf, r: 7, fortune: false, fortunes: [name] });
      edges.push({ from: hub, to: leaf, kind: "owns", controls: true });
    }
  }
  return { nodes, edges };
}

/** How many pairs of edges cross, as straight lines. */
function crossings(places, edges) {
  const side = (p, q, r) =>
    Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  let count = 0;
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const ends = [edges[i].from, edges[i].to, edges[j].from, edges[j].to];
      if (new Set(ends).size < 4) continue;
      const [p, q, r, s] = ends.map((id) => places.get(id));
      if (side(p, q, r) !== side(p, q, s) && side(r, s, p) !== side(r, s, q)) {
        count++;
      }
    }
  }
  return count;
}

test("the layout places every node, none over another", () => {
  const places = layoutMap(NODES, EDGES);
  assert.deepEqual([...places.keys()].sort(), NODES.map((n) => n.id).sort());
  for (let i = 0; i < NODES.length; i++) {
    for (let j = i + 1; j < NODES.length; j++) {
      const [a, b] = [NODES[i], NODES[j]];
      assert.ok(gap(places, a.id, b.id) >= a.r + b.r, `${a.id}, ${b.id}`);
    }
  }
});

test("the same graph and seed land the same", () => {
  assert.deepEqual(layoutMap(NODES, EDGES), layoutMap(NODES, EDGES));
});

test("a node stays near its fortune", () => {
  const places = layoutMap(NODES, EDGES);
  assert.ok(gap(places, "L1", "L") < gap(places, "L1", "F"));
  assert.ok(gap(places, "F1", "F") < gap(places, "F1", "G"));
  assert.ok(gap(places, "P", "G") < gap(places, "P", "L"));
});

test("the fortunes sit at the heart, what they hold around them", () => {
  const places = layoutMap(NODES, EDGES);
  const fortunes = NODES.filter((n) => n.fortune).map((n) => n.id);
  const outermost = Math.max(...fortunes.map((f) => radius(places, f)));
  for (const node of NODES.filter((n) => !n.fortune)) {
    assert.ok(radius(places, node.id) > outermost, node.id);
  }
});

test("a fortune with nothing below it sits in the core, inside the others", () => {
  const nodes = [
    ...NODES,
    { id: "lone", r: 16, fortune: true, fortunes: ["lone"] },
  ];
  const places = layoutMap(nodes, EDGES);
  for (const f of ["F", "G", "L"]) {
    assert.ok(radius(places, "lone") < radius(places, f), f);
  }
});

test("two fortunes sharing a node sit side by side on the circle", () => {
  const parts = ["A", "B", "C", "D", "E", "H"].map((f) =>
    constellation(f, 2, 2),
  );
  const nodes = parts.flatMap((part) => part.nodes);
  const edges = parts.flatMap((part) => part.edges);
  // A and D share a company; the order they are given in keeps them apart.
  nodes.push({ id: "shared", r: 7, fortune: false, fortunes: ["A", "D"] });
  edges.push({ from: "A0", to: "shared", kind: "owns", controls: false });
  edges.push({ from: "D0", to: "shared", kind: "owns", controls: false });
  const places = layoutMap(nodes, edges);
  const around = ["A", "B", "C", "D", "E", "H"].sort(
    (a, b) => angle(places, a) - angle(places, b),
  );
  const at = around.indexOf("A");
  const beside = [around.at(at - 1), around[(at + 1) % around.length]];
  assert.ok(beside.includes("D"), `A between ${beside}`);
});

test("a tree is drawn without a crossing", () => {
  const { nodes, edges } = constellation("T", 5, 6);
  assert.equal(crossings(layoutMap(nodes, edges), edges), 0);
});

test("a small constellation and a large one end at about the same radius", () => {
  const small = constellation("S", 2, 3);
  const large = constellation("B", 6, 12);
  const nodes = [...small.nodes, ...large.nodes];
  const places = layoutMap(nodes, [...small.edges, ...large.edges]);
  const reach = (name) =>
    Math.max(
      ...nodes
        .filter((n) => n.fortunes[0] === name)
        .map((n) => radius(places, n.id)),
    );
  const [s, b] = [reach("S"), reach("B")];
  assert.ok(Math.abs(s - b) < 0.25 * Math.max(s, b), `${s} and ${b}`);
});

test("leaves sit in a bubble round their parent, nearer it than any other", () => {
  const { nodes, edges } = constellation("T", 4, 8);
  const places = layoutMap(nodes, edges);
  const hubs = ["T0", "T1", "T2", "T3"];
  for (const hub of hubs) {
    for (let j = 0; j < 8; j++) {
      const leaf = `${hub}.${j}`;
      for (const other of hubs.filter((h) => h !== hub)) {
        assert.ok(gap(places, leaf, hub) < gap(places, leaf, other), leaf);
      }
    }
  }
});
