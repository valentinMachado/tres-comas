import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LAYOUT,
  frameOf,
  layoutMap,
  placesOf,
  treeOf,
} from "../../src/shared/layout.js";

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
const angle = (places, id) => Math.atan2(places.get(id).y, places.get(id).x);
const frame = frameOf(LAYOUT.aspect, LAYOUT.power);
/** How far out a node is, in frames: 1 on the frame through the unit's. */
const level = (places, id) => {
  const { x, y } = places.get(id);
  const unit = frame.at(Math.atan2(y, x), 1);
  return Math.hypot(x, y) / Math.hypot(unit.x, unit.y);
};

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

test("the fortunes sit on a frame, what they hold outside it, their kin inside", () => {
  const places = layoutMap(NODES, EDGES);
  const fortunes = ["F", "G", "L"].map((f) => level(places, f));
  const ring = Math.max(...fortunes);
  assert.ok(Math.min(...fortunes) > 0.9 * ring, `${fortunes}`);
  for (const id of ["P", "F1", "F2", "F3", "G1"]) {
    assert.ok(level(places, id) > ring, id);
  }
  assert.ok(level(places, "L1") < level(places, "L"));
});

test("a fortune with no line is left off the map", () => {
  const nodes = [
    ...NODES,
    { id: "lone", r: 16, fortune: true, fortunes: ["lone"] },
  ];
  const places = layoutMap(nodes, EDGES);
  assert.equal(places.has("lone"), false);
  assert.equal(places.size, NODES.length);
});

test("the frame is wider than tall", () => {
  const parts = ["A", "B", "C", "D", "E", "H", "I", "J"].map((f) =>
    constellation(f, 3, 3),
  );
  const nodes = parts.flatMap((part) => part.nodes);
  const places = layoutMap(
    nodes,
    parts.flatMap((part) => part.edges),
  );
  const xs = [...places.values()].map((p) => p.x);
  const ys = [...places.values()].map((p) => p.y);
  const wide = Math.max(...xs) - Math.min(...xs);
  const tall = Math.max(...ys) - Math.min(...ys);
  assert.ok(wide > tall, `${wide} by ${tall}`);
});

test("two fortunes sharing a node sit side by side on the frame", () => {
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

test("two lines from one node never run alongside each other", () => {
  // A deep tree among many small ones, whose sector alone would be thin.
  const parts = Array.from({ length: 24 }, (_, i) =>
    constellation(`s${i}`, 1, 1),
  );
  const nodes = parts.flatMap((part) => part.nodes);
  const edges = parts.flatMap((part) => part.edges);
  const add = (id, above) => {
    nodes.push({ id, r: 8, fortune: false, fortunes: ["K"] });
    edges.push({ from: above, to: id, kind: "owns", controls: true });
  };
  nodes.push({ id: "K", r: 20, fortune: true, fortunes: ["K"] });
  add("K.hub", "K");
  for (let i = 0; i < 8; i++) {
    add(`K${i}`, "K.hub");
    for (let j = 0; j < 2; j++) {
      add(`K${i}.${j}`, `K${i}`);
      add(`K${i}.${j}.leaf`, `K${i}.${j}`);
    }
  }
  const places = layoutMap(nodes, edges);
  const radius = new Map(nodes.map((n) => [n.id, n.r]));
  /** How far the point r is from the segment from p to q. */
  const off = (p, q, r) => {
    const [dx, dy] = [q.x - p.x, q.y - p.y];
    const t = Math.max(
      0,
      Math.min(1, ((r.x - p.x) * dx + (r.y - p.y) * dy) / (dx * dx + dy * dy)),
    );
    return Math.hypot(p.x + t * dx - r.x, p.y + t * dy - r.y);
  };
  const tree = treeOf(nodes, edges);
  for (const [a, above] of tree) {
    for (const [b, same] of tree) {
      if (a === b || above !== same) continue;
      const at = places.get(above);
      const [near, far] =
        gap(places, a, above) < gap(places, b, above) ? [a, b] : [b, a];
      const clear = off(at, places.get(far), places.get(near));
      assert.ok(clear > radius.get(near), `${above}: ${far} past ${near}`);
    }
  }
});

test("a node's children sit near it, however wide what hangs from them", () => {
  const nodes = [{ id: "W", r: 20, fortune: true, fortunes: ["W"] }];
  const edges = [];
  const add = (id, above) => {
    nodes.push({ id, r: 8, fortune: false, fortunes: ["W"] });
    edges.push({ from: above, to: id, kind: "owns", controls: true });
  };
  add("hub", "W");
  for (const side of ["a", "b"]) {
    add(side, "hub");
    for (let i = 0; i < 6; i++) {
      add(`${side}${i}`, side);
      for (let j = 0; j < 4; j++) add(`${side}${i}.${j}`, `${side}${i}`);
    }
  }
  const places = layoutMap(nodes, edges);
  assert.equal(crossings(places, edges), 0);
  const xs = [...places.values()].map((p) => p.x);
  const ys = [...places.values()].map((p) => p.y);
  const size = Math.hypot(
    Math.max(...xs) - Math.min(...xs),
    Math.max(...ys) - Math.min(...ys),
  );
  for (const side of ["a", "b"]) {
    assert.ok(gap(places, side, "hub") < size / 4, `${side} far from hub`);
  }
});

test("a large tree takes more of the frame than a small one", () => {
  const small = constellation("S", 2, 3);
  const large = constellation("B", 6, 12);
  const nodes = [...small.nodes, ...large.nodes];
  const places = layoutMap(nodes, [...small.edges, ...large.edges]);
  const spread = (name) => {
    const angles = nodes
      .filter((n) => n.fortunes[0] === name && !n.fortune)
      .map((n) => angle(places, n.id));
    // Measured round the tree's own fortune, so no tree straddles ±π.
    const at = angle(places, name);
    const turned = angles.map(
      (t) => ((t - at + 3 * Math.PI) % (2 * Math.PI)) - Math.PI,
    );
    return Math.max(...turned) - Math.min(...turned);
  };
  assert.ok(spread("B") > spread("S"), `${spread("B")} and ${spread("S")}`);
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

test("a relative kin to the next fortune sits between the two, inside the frame", () => {
  // D, B's daughter, married to N: the poster draws her between them.
  const parts = ["B", "N", "X", "Y"].map((f) => constellation(f, 2, 2));
  const nodes = [
    ...parts.flatMap((part) => part.nodes),
    { id: "D", r: 7, fortune: false, fortunes: ["B", "N"] },
    { id: "K", r: 7, fortune: false, fortunes: ["B", "N"] },
  ];
  const edges = [
    ...parts.flatMap((part) => part.edges),
    { from: "B", to: "D", kind: "parent_of" },
    { from: "D", to: "N", kind: "spouse_of" },
    { from: "D", to: "K", kind: "parent_of" },
    { from: "N", to: "K", kind: "parent_of" },
  ];
  const places = layoutMap(nodes, edges);
  const [toB, toN] = [gap(places, "D", "B"), gap(places, "D", "N")];
  assert.ok(
    Math.abs(toB - toN) < 0.1 * gap(places, "B", "N"),
    `${toB}, ${toN}`,
  );
  for (const other of ["X", "Y"]) {
    assert.ok(Math.max(toB, toN) < gap(places, "D", other), other);
  }
  assert.ok(level(places, "D") < level(places, "B"), "inside the frame");
});

test("a large fan is looser than a small one", () => {
  const spacing = (leaves) => {
    const { nodes, edges } = constellation("T", 1, leaves);
    const places = layoutMap(nodes, edges);
    const out = Array.from({ length: leaves }, (_, j) =>
      gap(places, `T0.${j}`, "T0"),
    );
    // The area each leaf takes, from the fan's outer radius.
    return Math.max(...out) ** 2 / leaves;
  };
  assert.ok(spacing(LAYOUT.crowd * 3) > 1.5 * spacing(LAYOUT.crowd));
});

test("the hints' order is the fortunes' order round the frame", () => {
  const names = ["A", "B", "C", "D", "E"];
  const parts = names.map((f) => constellation(f, 2, 2));
  const nodes = parts.flatMap((part) => part.nodes);
  const edges = parts.flatMap((part) => part.edges);
  const order = ["A", "D", "B", "E", "C"];
  const places = layoutMap(nodes, edges, { hints: { order } });
  const around = [...names].sort((a, b) => angle(places, a) - angle(places, b));
  const from = around.indexOf("A");
  const turned = [...around.slice(from), ...around.slice(0, from)];
  // Either way round, the order is the hints'.
  const backward = [order[0], ...order.slice(1).reverse()];
  assert.ok(
    JSON.stringify(turned) === JSON.stringify(order) ||
      JSON.stringify(turned) === JSON.stringify(backward),
    `${turned}`,
  );
});

test("a fortune the hints do not name still gets its place", () => {
  const { nodes, edges } = constellation("T", 2, 2);
  const other = constellation("U", 2, 2);
  const places = layoutMap(
    [...nodes, ...other.nodes],
    [...edges, ...other.edges],
    { hints: { order: ["T", "gone"] } },
  );
  assert.ok(places.has("U"));
});

test("a nudge moves a node and what hangs from it, nothing else", () => {
  const { nodes, edges } = constellation("T", 3, 4);
  const before = layoutMap(nodes, edges);
  const after = layoutMap(nodes, edges, {
    hints: { nudges: [{ ref: "T1", dx: 40, dy: -25 }] },
  });
  for (const node of nodes) {
    const moved = node.id === "T1" || node.id.startsWith("T1.");
    const [a, b] = [before.get(node.id), after.get(node.id)];
    assert.deepEqual(
      { x: Math.round(b.x - a.x), y: Math.round(b.y - a.y) },
      moved ? { x: 40, y: -25 } : { x: 0, y: 0 },
      node.id,
    );
  }
});

test("the tree a layout draws hangs every node but a fortune from a parent", () => {
  const parent = treeOf(NODES, EDGES);
  assert.equal(parent.get("F1"), "F");
  assert.equal(parent.get("L1"), "L");
  assert.ok(["F2", "G1"].includes(parent.get("P")));
  assert.equal(parent.has("F"), false);
});

/** The demo graph as the server sends it: refs, not ids. */
const REFS = NODES.map(({ id, ...node }) => ({ ref: id, ...node }));

test("places stored are kept, a node gained since sits by a neighbour", () => {
  const stored = new Map(
    [...layoutMap(NODES, EDGES)].filter(([id]) => id !== "F3"),
  );
  const places = placesOf(REFS, EDGES, stored);
  for (const [id, at] of stored) assert.deepEqual(places.get(id), at, id);
  const beside = gap(places, "F3", "F1");
  assert.ok(beside < 7 + 7 + LAYOUT.leaf + 1, `${beside}`);
});

test("with no place stored, the map is laid out whole", () => {
  assert.deepEqual(placesOf(REFS, EDGES, new Map()), layoutMap(NODES, EDGES));
});

test("a fortune with no line gets no place, even one stored", () => {
  const nodes = [...REFS, { ref: "lone", r: 16, fortune: true, fortunes: [] }];
  const stored = new Map([
    ...layoutMap(NODES, EDGES),
    ["lone", { x: 0, y: 0 }],
  ]);
  assert.equal(placesOf(nodes, EDGES, stored).has("lone"), false);
});
