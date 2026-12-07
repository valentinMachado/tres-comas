import { createLayout, seededRandom } from "./forces.js";
import { RADII, STROKES, strokeOf } from "./map.js";

/**
 * Where every node of the map sits (docs/DESIGN.md § The map): a disc, the
 * fortunes at its heart, each fortune's constellation in a sector of its
 * own around it, two fortunes that share a node or an edge side by side,
 * every company in the middle of a bubble of what it holds (the Acrimed /
 * Monde diplomatique map), and every bubble taking its room wherever it
 * is, so the disc is evenly filled. Pure; the server runs it once per graph (src/server/map.js)
 * with a fixed seed, so every visitor sees the same map.
 *
 * In steps:
 *
 * 1. A spanning forest: each node hangs from one parent, every tree rooted at
 *    a fortune. A node is reached first from its own fortune's side, then
 *    the deepest of its owners becomes its parent, so a shortcut from an
 *    ancestor stays inside that ancestor's sector instead of crossing it.
 * 2. The fortunes around the circle, in the order that keeps those which
 *    share nodes or edges closest, each sector as wide as the room its tree
 *    takes; a fortune with nothing below it sits in the core.
 * 3. A leaf (a node with no child and no edge but to its parent) joins its
 *    parent's bubble; the rest, the skeleton, is laid out as bubbles. In
 *    each sector a radial tree, a subtree's angle by the room its bubbles
 *    take, so its edges never cross; then every bubble by equal area,
 *    outward depth by depth, so every sector ends at the same radius and
 *    the disc fills evenly. Siblings are ordered by where the rest of their
 *    edges lead, over a few passes, and the pass crossing least is kept.
 * 4. A light force simulation of the bubbles, each held near its place,
 *    undoes their overlaps; then the leaves in a sunflower round their
 *    parent, off the corridors its other edges run along, and a last tidy
 *    pass for what still touches.
 */

/**
 * The layout's settings.
 *
 * - `seed`: the seed of its randomness, so a graph always lands the same.
 * - `leaf`: the spacing of the leaves round their parent.
 * - `cloud`: how loosely the leaves fill their bubble, 1 the tightest.
 * - `spare`: how many more seats a bubble has than leaves, for the
 *   corridors left free.
 * - `corridor`: the half-width, in radians, of the corridor kept free of
 *   leaves along each other edge of a node, near the node.
 * - `gap`: the room kept between two bubbles.
 * - `ringFill`: the share of their ring the fortunes' discs take.
 * - `apart`: the gap kept between two fortunes' discs.
 * - `ringGap`: between the ring of fortunes and the first possessions.
 * - `tries`: how many reorderings of the fortunes are tried.
 * - `passes`: how many times the siblings are reordered.
 * - `pull`: how strongly a bubble is held near its place (`FORCES.home`).
 * - `link`: the stiffness of an edge between bubbles (`FORCES.link`).
 * - `padding`: the gap the simulation keeps between two bubbles.
 * - `ticks`: the most ticks the bubbles' simulation runs; `tidy`, the last
 *   one's, that only undoes what overlap is left.
 */
export const LAYOUT = Object.freeze({
  seed: 1,
  leaf: 26,
  cloud: 1.2,
  spare: 1.4,
  corridor: 0.35,
  gap: 16,
  ringFill: 0.6,
  apart: 18,
  ringGap: 20,
  tries: 20000,
  passes: 8,
  pull: 0.3,
  link: 0.2,
  padding: 10,
  ticks: 300,
  tidy: 60,
});

/**
 * Where every node of the map sits. The same graph and seed give the same
 * places.
 *
 * @param {ReadonlyArray<{ id: string, r: number, fortune: boolean,
 *   fortunes: ReadonlyArray<string> }>} nodes
 * @param {ReadonlyArray<{ from: string, to: string, kind: string,
 *   controls?: boolean }>} edges Edges to an unknown node are ignored.
 * @param {{ seed?: number }} [options]
 * @returns {Map<string, { x: number, y: number }>} Rounded to a tenth.
 */
export function layoutMap(nodes, edges, { seed = LAYOUT.seed } = {}) {
  const random = seededRandom(seed);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const links = edges.filter(
    (e) => byId.has(e.from) && byId.has(e.to) && e.from !== e.to,
  );
  const forest = forestOf(nodes, links);
  const { parent, children } = forest;
  const shortcuts = links.filter(
    (e) => parent.get(e.from) !== e.to && parent.get(e.to) !== e.from,
  );
  const ends = new Set(shortcuts.flatMap((e) => [e.from, e.to]));

  /** A leaf: no child and no edge but to its parent; it joins its bubble. */
  const isLeaf = (id) =>
    parent.has(id) && children.get(id).length === 0 && !ends.has(id);
  const leavesOf = (id) => children.get(id).filter(isLeaf);
  /** How far the k-th seat of a node's sunflower is from it. */
  const seat = (id, k) => {
    const inner = byId.get(id).r + LAYOUT.leaf;
    return Math.sqrt(inner ** 2 + LAYOUT.leaf ** 2 * LAYOUT.cloud * (k + 0.5));
  };
  /** The radius of a node with its leaves round it. */
  const bubbleOf = (id) => {
    const count = leavesOf(id).length;
    if (count === 0) return byId.get(id).r;
    return seat(id, count * LAYOUT.spare) + RADII.nodeMax / 2;
  };
  /** The room a node takes: its bubble's square, nothing for a leaf. */
  const own = (id) => (isLeaf(id) ? 0 : (2 * bubbleOf(id) + LAYOUT.gap) ** 2);
  /** @type {Map<string, number>} */
  const room = new Map();
  const roomOf = (id) => {
    let sum = own(id);
    for (const child of children.get(id)) sum += roomOf(child);
    room.set(id, sum);
    return sum;
  };
  for (const f of forest.fortunes) roomOf(f);
  const below = (f) => room.get(f) - own(f);

  const outer = forest.fortunes.filter((f) => children.get(f).length > 0);
  const core = forest.fortunes.filter((f) => children.get(f).length === 0);
  const order = circularOrder(
    outer,
    below,
    affinityOf(nodes, links, forest),
    random,
  );
  const total = order.reduce((sum, f) => sum + below(f), 0);
  /** @type {Map<string, [number, number]>} */
  const sectors = new Map();
  let swept = 0;
  for (const f of order) {
    const from = (swept / total) * 2 * Math.PI;
    swept += below(f);
    sectors.set(f, [from, (swept / total) * 2 * Math.PI]);
  }

  /** @type {Map<string, { x: number, y: number }>} */
  const places = new Map();
  const start = placeFortunes(order, core, sectors, byId, places);

  /** Where a node's lean is measured from: its place, else its sectors. */
  const angleOf = (id) => {
    const place = places.get(id);
    if (place) return Math.atan2(place.y, place.x);
    for (const f of byId.get(id).fortunes) {
      if (sectors.has(f)) return middle(sectors.get(f));
    }
    return null;
  };
  /** @type {Map<string, number>} */
  const lean = new Map();
  /** @type {Map<string, number>} */
  const angle = new Map();
  const spread = (id, from, to) => {
    angle.set(id, (from + to) / 2);
    const kids = [...children.get(id)].sort(
      (a, b) =>
        (lean.get(a) ?? 0) - (lean.get(b) ?? 0) ||
        room.get(b) - room.get(a) ||
        (a < b ? -1 : 1),
    );
    const sum = kids.reduce((s, kid) => s + room.get(kid), 0);
    let at = from;
    for (const kid of kids) {
      const next = at + ((to - from) * room.get(kid)) / sum;
      spread(kid, at, next);
      at = next;
    }
  };
  /** A node outside every tree sits by its fortunes, or at angle 0. */
  const angleFor = (id) => angle.get(id) ?? angleOf(id) ?? 0;
  const skeleton = nodes
    .filter((node) => !node.fortune && !isLeaf(node.id))
    .map((node) => node.id);
  // Bubble by bubble, depth by depth, each centred on the area it adds.
  const lay = () => {
    for (const f of order) spread(f, ...sectors.get(f));
    const sorted = [...skeleton].sort(
      (a, b) =>
        forest.depth.get(a) - forest.depth.get(b) ||
        angleFor(a) - angleFor(b) ||
        (a < b ? -1 : 1),
    );
    let area = Math.PI * start * start;
    for (const id of sorted) {
      const radius = Math.sqrt((area + own(id) / 2) / Math.PI);
      area += own(id);
      const t = angleFor(id);
      places.set(id, { x: Math.cos(t) * radius, y: Math.sin(t) * radius });
    }
  };

  lay();
  let fewest = crossingsOf(shortcuts, links, places);
  let best = new Map(places);
  for (let pass = 0; pass < LAYOUT.passes; pass++) {
    for (const id of parent.keys()) {
      lean.set(id, leanOf(id, angleOf(parent.get(id)), forest, angleOf));
    }
    lay();
    const crossings = crossingsOf(shortcuts, links, places);
    if (crossings < fewest) {
      fewest = crossings;
      best = new Map(places);
    }
  }

  const bubbles = createLayout({
    random,
    gravity: 0,
    charge: 0,
    home: LAYOUT.pull,
    link: LAYOUT.link,
    padding: LAYOUT.padding,
  });
  bubbles.set(
    nodes
      .filter((node) => !isLeaf(node.id))
      .map((node) => ({
        id: node.id,
        r: bubbleOf(node.id),
        ...best.get(node.id),
        home: best.get(node.id),
      })),
    links
      .filter((e) => !isLeaf(e.from) && !isLeaf(e.to))
      .map((e) => ({
        source: e.from,
        target: e.to,
        length: STROKES[strokeOf(e)].length,
      })),
  );
  bubbles.settle(LAYOUT.ticks);
  for (const body of bubbles.nodes()) {
    places.set(body.id, { x: body.x, y: body.y });
  }

  // The leaves in a sunflower round each node, off its other edges.
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (const id of [...order, ...skeleton]) {
    const at = places.get(id);
    const outward = Math.atan2(at.y, at.x);
    const corridors = forest.neighbours
      .get(id)
      .filter((other) => !isLeaf(other))
      .map((other) =>
        Math.atan2(places.get(other).y - at.y, places.get(other).x - at.x),
      );
    let k = 0;
    for (const leaf of leavesOf(id).sort()) {
      // Seats in a corridor are skipped; past twice the spares, any will do.
      for (let skipped = 0; ; k++, skipped++) {
        const d = seat(id, k);
        const u = outward + k * golden;
        const narrow = LAYOUT.corridor * Math.min(1, (2 * seat(id, 0)) / d);
        const free = corridors.every((v) => Math.abs(turn(u - v)) > narrow);
        if (free || skipped > 2 * leavesOf(id).length) {
          places.set(leaf, {
            x: at.x + Math.cos(u) * d,
            y: at.y + Math.sin(u) * d,
          });
          k++;
          break;
        }
      }
    }
  }

  const tidy = createLayout({
    random,
    gravity: 0,
    charge: 0,
    home: 1,
    link: 0,
  });
  tidy.set(
    nodes.map((node) => ({
      id: node.id,
      r: node.r,
      ...places.get(node.id),
      home: places.get(node.id),
    })),
  );
  tidy.settle(LAYOUT.tidy);

  const round = (value) => Math.round(value * 10) / 10;
  return new Map(
    [...tidy.nodes()].map((body) => [
      body.id,
      { x: round(body.x), y: round(body.y) },
    ]),
  );
}

/**
 * The spanning forest of the map: each node's parent, its fortune (the
 * tree's root) and its depth, each node's children and its neighbours
 * along any edge. A node is first
 * reached from its own fortune's side, along control before minority,
 * family and board; nodes no fortune of theirs reaches are then reached
 * from anywhere. Then the deepest of a node's owners in the same tree
 * becomes its parent, until none changes.
 *
 * @param {ReadonlyArray<{ id: string, fortune: boolean,
 *   fortunes: ReadonlyArray<string> }>} nodes
 * @param {ReadonlyArray<{ from: string, to: string, kind: string,
 *   controls?: boolean }>} links Between known nodes only.
 */
function forestOf(nodes, links) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const fortunes = nodes
    .filter((node) => node.fortune)
    .map((node) => node.id)
    .sort();
  const isFortune = new Set(fortunes);
  /** @type {Map<string, string[]>} */
  const neighbours = new Map(nodes.map((node) => [node.id, []]));
  const shortest = [...links].sort(
    (a, b) => STROKES[strokeOf(a)].length - STROKES[strokeOf(b)].length,
  );
  for (const e of shortest) {
    neighbours.get(e.from).push(e.to);
    neighbours.get(e.to).push(e.from);
  }

  /** @type {Map<string, string>} */
  const parent = new Map();
  /** @type {Map<string, string>} */
  const root = new Map(fortunes.map((f) => [f, f]));
  for (const ownSide of [true, false]) {
    const queue = [...root.keys()];
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i];
      for (const next of neighbours.get(id)) {
        if (root.has(next) || isFortune.has(next)) continue;
        if (ownSide && !byId.get(next).fortunes.includes(root.get(id))) {
          continue;
        }
        root.set(next, root.get(id));
        parent.set(next, id);
        queue.push(next);
      }
    }
  }

  /** @type {Map<string, string[]>} */
  const owners = new Map();
  for (const e of links) {
    if (e.kind !== "owns") continue;
    if (!owners.has(e.to)) owners.set(e.to, []);
    owners.get(e.to).push(e.from);
  }
  const depthOf = (id) => {
    let depth = 0;
    for (let at = id; parent.has(at); at = parent.get(at)) depth++;
    return depth;
  };
  const isAbove = (id, below) => {
    for (let at = id; at != null; at = parent.get(at)) {
      if (at === below) return true;
    }
    return false;
  };
  // Each change deepens a node, so this ends; the bound is a safeguard.
  for (let changed = true, round = 0; changed && round < 50; round++) {
    changed = false;
    for (const id of parent.keys()) {
      let best = parent.get(id);
      let deepest = depthOf(best);
      for (const owner of owners.get(id) ?? []) {
        if (root.get(owner) !== root.get(id) || isAbove(owner, id)) continue;
        const depth = depthOf(owner);
        if (depth > deepest) [best, deepest] = [owner, depth];
      }
      if (best !== parent.get(id)) {
        parent.set(id, best);
        changed = true;
      }
    }
  }

  /** @type {Map<string, string[]>} */
  const children = new Map(nodes.map((node) => [node.id, []]));
  for (const [child, above] of parent) children.get(above).push(child);
  // A node no fortune reaches counts as one level deeper than the deepest.
  const depth = new Map(nodes.map((node) => [node.id, depthOf(node.id)]));
  const deepest = Math.max(0, ...depth.values()) + 1;
  for (const node of nodes) {
    if (!root.has(node.id)) depth.set(node.id, deepest);
  }
  return { fortunes, neighbours, parent, root, depth, children };
}

/**
 * How much each pair of fortunes is tied: a node both reach, an edge between
 * their trees, each counting one.
 *
 * @param {ReadonlyArray<{ id: string, fortunes: ReadonlyArray<string> }>} nodes
 * @param {ReadonlyArray<{ from: string, to: string }>} links
 * @param {ReturnType<typeof forestOf>} forest
 * @returns {Map<string, Map<string, number>>}
 */
function affinityOf(nodes, links, forest) {
  const ties = new Map(forest.fortunes.map((f) => [f, new Map()]));
  const tie = (a, b) => {
    if (a == null || b == null || a === b) return;
    if (!ties.has(a) || !ties.has(b)) return;
    ties.get(a).set(b, (ties.get(a).get(b) ?? 0) + 1);
    ties.get(b).set(a, (ties.get(b).get(a) ?? 0) + 1);
  };
  for (const node of nodes) {
    const homes = [...new Set(node.fortunes)];
    for (let i = 0; i < homes.length; i++) {
      for (let j = i + 1; j < homes.length; j++) tie(homes[i], homes[j]);
    }
  }
  for (const e of links) tie(forest.root.get(e.from), forest.root.get(e.to));
  return ties;
}

/**
 * The fortunes around the circle: starting from the largest first, a
 * stretch of the order reversed whenever that brings tied fortunes closer
 * (each tie weighted by how far apart their sectors' middles are).
 *
 * @param {string[]} fortunes
 * @param {(f: string) => number} width A fortune's sector, in any unit.
 * @param {Map<string, Map<string, number>>} ties
 * @param {() => number} random
 * @returns {string[]}
 */
function circularOrder(fortunes, width, ties, random) {
  const total = fortunes.reduce((sum, f) => sum + width(f), 0);
  const cost = (order) => {
    const at = new Map();
    let swept = 0;
    for (const f of order) {
      at.set(f, (swept + width(f) / 2) / total);
      swept += width(f);
    }
    let sum = 0;
    for (const a of order) {
      for (const [b, weight] of ties.get(a)) {
        if (a >= b || !at.has(b)) continue;
        const apart = Math.abs(at.get(a) - at.get(b));
        sum += weight * Math.min(apart, 1 - apart);
      }
    }
    return sum;
  };
  let order = [...fortunes].sort(
    (a, b) => width(b) - width(a) || (a < b ? -1 : 1),
  );
  let best = cost(order);
  for (let tried = 0; tried < LAYOUT.tries && order.length > 2; tried++) {
    const i = Math.floor(random() * order.length);
    const j = Math.floor(random() * order.length);
    if (i === j) continue;
    const [lo, hi] = i < j ? [i, j] : [j, i];
    const next = [
      ...order.slice(0, lo),
      ...order.slice(lo, hi + 1).reverse(),
      ...order.slice(hi + 1),
    ];
    const value = cost(next);
    if (value < best) [order, best] = [next, value];
  }
  return order;
}

/**
 * Places the fortunes: those with a constellation on a ring, each at its
 * sector's middle, pushed apart along the ring until their discs fit; the
 * others in a sunflower inside it. Returns where the possessions start.
 *
 * @param {string[]} order
 * @param {string[]} core
 * @param {Map<string, [number, number]>} sectors
 * @param {Map<string, { r: number }>} byId
 * @param {Map<string, { x: number, y: number }>} places Filled.
 * @returns {number}
 */
function placeFortunes(order, core, sectors, byId, places) {
  const padding = LAYOUT.apart;
  const radiusOf = (f) => byId.get(f).r;
  const largest = Math.max(0, ...order.map(radiusOf));
  const ring = Math.max(
    order.reduce((sum, f) => sum + 2 * radiusOf(f) + padding, 0) /
      (2 * Math.PI * LAYOUT.ringFill),
    core.length > 0 ? largest * 2 + padding : 0,
  );
  const angles = order.map((f) => middle(sectors.get(f)));
  for (let round = 0; round < 500 && order.length > 1; round++) {
    for (let i = 0; i < order.length; i++) {
      const j = (i + 1) % order.length;
      const gap = (angles[j] - angles[i] + 2 * Math.PI) % (2 * Math.PI);
      const need = (radiusOf(order[i]) + radiusOf(order[j]) + padding) / ring;
      if (gap < need) {
        angles[i] -= (need - gap) / 2;
        angles[j] += (need - gap) / 2;
      }
    }
  }
  order.forEach((f, i) =>
    places.set(f, {
      x: Math.cos(angles[i]) * ring,
      y: Math.sin(angles[i]) * ring,
    }),
  );
  const inside = ring - largest - padding;
  const golden = Math.PI * (3 - Math.sqrt(5));
  core.forEach((f, i) => {
    const radius = inside * Math.sqrt((i + 0.5) / core.length);
    places.set(f, {
      x: Math.cos(i * golden) * radius,
      y: Math.sin(i * golden) * radius,
    });
  });
  return ring + largest + LAYOUT.ringGap;
}

/**
 * Which way a subtree leans among its siblings: the mean angle, from its
 * parent's, of the nodes its other edges lead to outside it.
 *
 * @param {string} id
 * @param {number | null} from
 * @param {ReturnType<typeof forestOf>} forest
 * @param {(id: string) => number | null} angleOf
 * @returns {number}
 */
function leanOf(id, from, forest, angleOf) {
  const inside = new Set();
  const walk = (at) => {
    inside.add(at);
    for (const child of forest.children.get(at)) walk(child);
  };
  walk(id);
  let sum = 0;
  let count = 0;
  for (const at of inside) {
    for (const other of forest.neighbours.get(at)) {
      if (inside.has(other) || other === forest.parent.get(id)) continue;
      const angle = angleOf(other);
      if (angle == null) continue;
      sum += turn(angle - (from ?? 0));
      count++;
    }
  }
  return count > 0 ? sum / count : 0;
}

/**
 * How many times the shortcuts (the edges outside the forest) cross any
 * edge, as straight lines: the tree's own edges never cross each other.
 *
 * @param {ReadonlyArray<{ from: string, to: string }>} shortcuts
 * @param {ReadonlyArray<{ from: string, to: string }>} links
 * @param {Map<string, { x: number, y: number }>} places
 * @returns {number}
 */
function crossingsOf(shortcuts, links, places) {
  let count = 0;
  for (const a of shortcuts) {
    for (const b of links) {
      if (a === b) continue;
      if (a.from === b.from || a.from === b.to) continue;
      if (a.to === b.from || a.to === b.to) continue;
      const [p, q, r, s] = [a.from, a.to, b.from, b.to].map((id) =>
        places.get(id),
      );
      // A leaf is placed last, in its bubble: only the bubbles count here.
      if (!p || !q || !r || !s) continue;
      if (side(p, q, r) !== side(p, q, s) && side(r, s, p) !== side(r, s, q)) {
        count++;
      }
    }
  }
  return count;
}

/** Which side of the line from p to q the point r is on. */
function side(p, q, r) {
  return Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
}

/** An angle brought into (-π, π]. */
function turn(angle) {
  const full = 2 * Math.PI;
  const wrapped = (((angle + Math.PI) % full) + full) % full;
  return wrapped - Math.PI;
}

/** The middle of an arc. */
function middle([from, to]) {
  return (from + to) / 2;
}
