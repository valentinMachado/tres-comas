import { test } from "node:test";
import assert from "node:assert/strict";
import { createLayout } from "../../src/shared/forces.js";
import { seededRandom } from "../helpers/quiz.js";

/** A star: a hub with leaves, and two loose nodes. */
const NODES = [
  { id: "hub", r: 20 },
  ...["a", "b", "c", "d"].map((id) => ({ id, r: 8 })),
  { id: "x", r: 10 },
  { id: "y", r: 10 },
];
const LINKS = ["a", "b", "c", "d"].map((leaf) => ({
  source: "hub",
  target: leaf,
  length: 60,
}));

const distance = (layout, a, b) =>
  Math.hypot(
    layout.get(a).x - layout.get(b).x,
    layout.get(a).y - layout.get(b).y,
  );

/** A layout of the star, run to rest. */
function settled() {
  const layout = createLayout({ random: seededRandom() });
  layout.set(NODES, LINKS);
  layout.settle();
  return layout;
}

test("a layout cools down and comes to rest", () => {
  const layout = createLayout({ random: seededRandom() });
  layout.set(NODES, LINKS);
  assert.equal(layout.alpha, 1);
  assert.ok(layout.moving);
  const ticks = layout.settle();
  assert.ok(ticks > 0 && ticks < 1000, `${ticks} ticks`);
  assert.equal(layout.moving, false);
  assert.equal(layout.tick(), false);
});

test("at rest, no two nodes overlap and every position is a number", () => {
  const layout = settled();
  const all = [...layout.nodes()];
  for (const body of all) {
    assert.ok(Number.isFinite(body.x) && Number.isFinite(body.y), body.id);
  }
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const gap = distance(layout, all[i].id, all[j].id);
      assert.ok(
        gap >= all[i].r + all[j].r,
        `${all[i].id} and ${all[j].id} overlap`,
      );
    }
  }
});

test("linked nodes end up near their length, closer than loose ones", () => {
  const layout = settled();
  for (const leaf of ["a", "b", "c", "d"]) {
    const d = distance(layout, "hub", leaf);
    assert.ok(d > 30 && d < 120, `${leaf} at ${d}`);
    assert.ok(d < distance(layout, leaf, "x"), leaf);
  }
});

test("gravity keeps the graph near the origin", () => {
  const layout = settled();
  for (const body of layout.nodes()) {
    assert.ok(Math.hypot(body.x, body.y) < 400, body.id);
  }
});

test("nodes starting on the same spot are pulled apart, never NaN", () => {
  const layout = createLayout({ random: seededRandom() });
  layout.set([
    { id: "p", r: 10, x: 0, y: 0 },
    { id: "q", r: 10, x: 0, y: 0 },
  ]);
  layout.settle();
  assert.ok(distance(layout, "p", "q") >= 20);
});

test("a graph given again keeps its nodes' places and adds the new next to a neighbour", () => {
  const layout = settled();
  const before = { ...layout.get("x") };
  layout.set(
    [...NODES, { id: "e", r: 8 }],
    [...LINKS, { source: "x", target: "e" }],
  );
  assert.equal(layout.alpha, 1);
  assert.equal(layout.get("x").x, before.x);
  assert.equal(layout.get("x").y, before.y);
  assert.ok(distance(layout, "x", "e") <= 80);
});

test("a node left out is dropped, and its links with it", () => {
  const layout = settled();
  layout.set(
    NODES.filter((n) => n.id !== "a"),
    LINKS.filter((l) => l.target !== "a"),
  );
  assert.equal(layout.get("a"), undefined);
  assert.equal([...layout.nodes()].length, NODES.length - 1);
  assert.ok(layout.moving, "warmed up again");
  layout.settle();
  assert.equal(layout.moving, false);
});

test("a node given a place lands there", () => {
  const layout = createLayout({ random: seededRandom() });
  layout.set([{ id: "p", r: 5, x: 300, y: -200 }]);
  assert.ok(Math.abs(layout.get("p").x - 300) < 1);
  assert.ok(Math.abs(layout.get("p").y + 200) < 1);
});

test("a link to a node the layout does not have is ignored", () => {
  const layout = createLayout({ random: seededRandom() });
  layout.set([{ id: "p", r: 5 }], [{ source: "p", target: "nowhere" }]);
  layout.settle();
  assert.ok(Number.isFinite(layout.get("p").x));
});

test("a new chain unrolls from the node it hangs from", () => {
  const layout = createLayout({ random: seededRandom() });
  layout.set([{ id: "root", r: 10, x: 1000, y: 1000 }]);
  // Given leaf first: it waits until the middle of the chain is placed.
  layout.set(
    [{ id: "leaf", r: 5 }, { id: "middle", r: 5 }, layout.get("root")],
    [
      { source: "middle", target: "leaf" },
      { source: "root", target: "middle" },
    ],
  );
  assert.ok(distance(layout, "root", "middle") <= 80);
  assert.ok(distance(layout, "middle", "leaf") <= 80);
});

test("a fixed node never moves, and the others still keep off it", () => {
  const layout = createLayout({ random: seededRandom() });
  layout.set(
    [
      { id: "anchor", r: 20, x: 50, y: -30, fixed: true },
      { id: "p", r: 8, x: 52, y: -30 },
      { id: "q", r: 8 },
    ],
    [
      { source: "anchor", target: "p", length: 60 },
      { source: "anchor", target: "q", length: 60 },
    ],
  );
  layout.settle();
  assert.deepEqual([layout.get("anchor").x, layout.get("anchor").y], [50, -30]);
  for (const leaf of ["p", "q"]) {
    assert.ok(distance(layout, "anchor", leaf) >= 28, leaf);
  }
});

test("a node given a home is held near it, against its links", () => {
  const layout = createLayout({ random: seededRandom(), gravity: 0 });
  layout.set(
    [
      { id: "anchor", r: 10, x: 0, y: 0, fixed: true },
      { id: "kept", r: 5, x: 50, y: 0, home: { x: 300, y: 0 } },
      { id: "free", r: 5, x: 0, y: 50 },
    ],
    [
      { source: "anchor", target: "kept", length: 50 },
      { source: "anchor", target: "free", length: 50 },
    ],
  );
  layout.settle();
  const kept = distance(layout, "anchor", "kept");
  const free = distance(layout, "anchor", "free");
  assert.ok(kept > free + 25, `${kept} against ${free}`);
});
