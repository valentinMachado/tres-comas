import { createLayout, seededRandom } from "./forces.js";
import { RADII, STROKES, foldFamily, strokeOf } from "./map.js";

/**
 * Where every node of the map sits (docs/DESIGN.md § The map), as the
 * poster « Médias français, qui possède quoi ? » of the Monde diplomatique
 * and Acrimed draws it: the fortunes on a frame round an empty centre, a
 * rounded rectangle wider than tall, each tree going outward from its place
 * on the frame, the relatives just inside it; two fortunes that share a node
 * or an edge side by side, every company in the middle of a bubble of what
 * it holds, and the whole evenly filled. Pure; `npm run layout` runs it
 * (src/layout/), with the curator's hints, and the database keeps the
 * places it gives.
 *
 * The plane is read in the frame's own polar coordinates: a direction and
 * a level, the level curves being the frame scaled (`frameOf`). Rays never
 * cross, so a radial tree drawn in them keeps its edges apart, as on a disc.
 *
 * In steps:
 *
 * 1. A spanning forest of the lines the page draws (`foldFamily`): each
 *    node hangs from one parent, every tree rooted at a fortune. A node is
 *    reached first from its own fortune's side, then the deepest of its
 *    owners becomes its parent, so a shortcut from an ancestor stays
 *    inside that ancestor's sector instead of crossing it. A fortune with no
 *    line at all is not drawn.
 * 2. Each tree a tidy tree in layers: a node's children all on one layer
 *    beyond it, each layer as far from the last as its widest bubble needs
 *    (`LAYOUT.layer` between); each node centred over its children, each
 *    subtree pushed against the last only as far as their bubbles on a
 *    common layer need, so a node's children sit close to it and its lines
 *    fan out instead of running alongside each other. The frame grows until
 *    every tree fits round it (the centre is left empty, as on the poster).
 * 3. The fortunes round the frame, in the order that keeps those which
 *    share nodes or edges closest (or the order the hints give), each
 *    stretch of the frame as wide as its tree; each fortune where its tree
 *    wants it, pushed along the frame until its disc fits. The relatives (a
 *    subtree of family lines only) in rows just inside the frame, under
 *    their fortune.
 * 4. A leaf (a node with no child and no edge but to its parent) joins its
 *    parent's bubble; the rest, the skeleton, is laid out as bubbles, each
 *    tree from its fortune's place. Children that reach further to the side
 *    than `LAYOUT.spread` lie on an arc round their parent rather than on
 *    the layer, with what hangs from them, so their lines still part.
 *    Siblings are ordered by where the rest of their edges lead, over a few
 *    passes, and the pass crossing least is kept.
 * 5. A light force simulation of the bubbles, each held near its place and
 *    the fortunes held on the frame, undoes their overlaps; then each leaf
 *    on the seat of its parent's sunflower that touches, crosses and hides
 *    least (`seatLeaves`), and a last tidy pass for what still touches.
 *    Last, the hints' nudges move a node and what hangs from it.
 */

/**
 * The layout's settings.
 *
 * - `seed`: the seed of its randomness, so a graph always lands the same.
 * - `aspect`: how much wider than tall the frame is.
 * - `power`: how square its corners are (2 an ellipse, higher squarer).
 * - `leaf`: the spacing of the leaves round their parent.
 * - `cloud`: how loosely the leaves fill their bubble, 1 the tightest.
 * - `crowd`: past how many leaves a bubble grows looser, in proportion,
 *   so a large fan (LVMH's) keeps room between its lines and its labels.
 * - `spare`: how many more seats a bubble has than leaves, so a leaf can
 *   keep off the lines that pass.
 * - `seats`: how many seats a leaf tries, for each leaf of its parent.
 * - `gap`: the room kept between two bubbles.
 * - `ringFill`: the share of the frame the fortunes' discs and their trees
 *   take: the larger, the tighter the frame.
 * - `apart`: the gap kept between two fortunes' discs.
 * - `ringGap`: between the fortunes' discs and the first possessions.
 * - `kin`: the gap between two relatives in a row inside the frame.
 * - `kinRow`: the fewest relatives a row holds, however narrow the slot.
 * - `tries`: how many reorderings of the fortunes are tried.
 * - `passes`: how many times the siblings are reordered.
 * - `pull`: how strongly a bubble is held near its place (`FORCES.home`).
 * - `link`: the stiffness of an edge between bubbles (`FORCES.link`).
 * - `padding`: the gap the simulation keeps between two bubbles.
 * - `ticks`: the most ticks the bubbles' simulation runs; `tidy`, the last
 *   one's, that only undoes what overlap is left.
 * - `layer`: the gap between two layers of a tree, past their bubbles.
 * - `spread`: how far to the side, in radians, a node's children lie as
 *   seen from it before they are pushed further out.
 */
export const LAYOUT = Object.freeze({
  seed: 1,
  aspect: 1.6,
  power: 4,
  leaf: 26,
  cloud: 1.2,
  crowd: 50,
  spare: 1.4,
  seats: 3,
  gap: 16,
  ringFill: 0.8,
  apart: 18,
  ringGap: 20,
  kin: 14,
  kinRow: 6,
  tries: 20000,
  passes: 8,
  pull: 0.3,
  link: 0.2,
  padding: 10,
  ticks: 300,
  tidy: 60,
  layer: 40,
  spread: 1.1,
});

/**
 * What the curator decided about the layout (`curation/layout.json`), so
 * a run lands the way they left it.
 *
 * - `order`: fortunes in their order round the frame; a fortune it does not
 *   name is put where it ties best.
 * - `nudges`: a node moved by `dx`, `dy` from where the layout puts it,
 *   with everything that hangs from it; `why` says what for, in French,
 *   for the next curator, and changes nothing.
 *
 * @typedef {object} LayoutHints
 * @property {ReadonlyArray<string>} [order]
 * @property {ReadonlyArray<{ ref: string, dx: number, dy: number,
 *   why?: string }>} [nudges]
 */

/**
 * Where every node of the map sits. The same graph, seed and hints give the
 * same places. A fortune with no line is left out: the map does not draw it.
 *
 * @param {ReadonlyArray<{ id: string, r: number, fortune: boolean,
 *   fortunes: ReadonlyArray<string> }>} nodes
 * @param {ReadonlyArray<{ from: string, to: string, kind: string,
 *   controls?: boolean }>} edges Edges to an unknown node are ignored.
 * @param {{ seed?: number, hints?: LayoutHints }} [options]
 * @returns {Map<string, { x: number, y: number }>} Rounded to a tenth.
 */
export function layoutMap(
  nodes,
  edges,
  { seed = LAYOUT.seed, hints = {} } = {},
) {
  const random = seededRandom(seed);
  const { drawn, links } = drawnOf(nodes, edges);
  const byId = new Map(drawn.map((node) => [node.id, node]));
  const frame = frameOf(LAYOUT.aspect, LAYOUT.power);
  const forest = forestOf(drawn, links);
  const { parent, children } = forest;
  const inward = kinOf(drawn, links, forest);
  const shortcuts = links.filter(
    (e) => parent.get(e.from) !== e.to && parent.get(e.to) !== e.from,
  );
  const ends = new Set(shortcuts.flatMap((e) => [e.from, e.to]));

  /** A leaf: no child and no edge but to its parent; it joins its bubble. */
  const isLeaf = (id) =>
    parent.has(id) &&
    !inward.has(id) &&
    children.get(id).length === 0 &&
    !ends.has(id);
  const leavesOf = (id) => children.get(id).filter(isLeaf);
  /** How far the k-th seat of a node's sunflower is from it. */
  const seat = (id, k) => {
    const inner = byId.get(id).r + LAYOUT.leaf;
    const loose = Math.max(1, leavesOf(id).length / LAYOUT.crowd);
    return Math.sqrt(
      inner ** 2 + LAYOUT.leaf ** 2 * LAYOUT.cloud * loose * (k + 0.5),
    );
  };
  /** The radius of a node with its leaves round it. */
  const bubbleOf = (id) => {
    const count = leavesOf(id).length;
    if (count === 0) return byId.get(id).r;
    return seat(id, count * LAYOUT.spare) + RADII.nodeMax / 2;
  };
  const slotOf = (f) => 2 * byId.get(f).r + LAYOUT.apart;
  const largest = Math.max(0, ...forest.fortunes.map((f) => byId.get(f).r));
  const inBubbles = (id) => !isLeaf(id) && !inward.has(id);
  /** The children laid out beyond a node: those with a bubble of their own. */
  const kidsOf = (id) => children.get(id).filter(inBubbles);
  /** How far each node's layer is beyond where the trees start. */
  /** @type {Map<string, number>} */
  const layer = new Map();
  for (const f of forest.fortunes) {
    layer.set(f, 0);
    // Layer by layer, each as far from the last as its bubbles need.
    let row = kidsOf(f);
    let at = 0;
    let before = 0;
    while (row.length > 0) {
      const widest = Math.max(...row.map(bubbleOf));
      at = before === 0 ? widest : at + before + widest + LAYOUT.layer;
      for (const id of row) layer.set(id, at);
      before = widest;
      row = row.flatMap(kidsOf);
    }
  }
  /** @type {Map<string, number>} */
  const lean = new Map();
  /** A node's children in their order round it. */
  const orderedKids = (id) =>
    kidsOf(id).sort(
      (a, b) => (lean.get(a) ?? 0) - (lean.get(b) ?? 0) || (a < b ? -1 : 1),
    );
  /**
   * Each tree packed as a tidy tree, along the frame (lengths along the unit
   * frame), with the trees starting at `start`: each node centred over its
   * children, each subtree pushed against the last one only as far as their
   * bubbles on a common layer need, so a node's children sit close to it
   * and what hangs from them takes the room further out. Gives each node's
   * offset from its parent and each fortune's extent, left and right of it.
   */
  const shapesFor = (start) => {
    /** @type {Map<string, number>} */
    const offset = new Map();
    /** @type {Map<string, [number, number]>} */
    const extent = new Map();
    /** A subtree's outline: its left and right on each layer, from its own. */
    const outline = (id) => {
      const half = byId.get(id).fortune
        ? slotOf(id) / (start - largest - LAYOUT.ringGap) / 2
        : (2 * bubbleOf(id) + LAYOUT.gap) / (start + layer.get(id)) / 2;
      const kids = orderedKids(id);
      if (kids.length === 0) return [[-half, half]];
      /** @type {[number, number][]} */
      let merged = [];
      const at = [];
      for (const kid of kids) {
        const shape = outline(kid);
        let x = 0;
        if (merged.length > 0) {
          x = -Infinity;
          for (let d = 0; d < Math.min(merged.length, shape.length); d++) {
            x = Math.max(x, merged[d][1] - shape[d][0]);
          }
        }
        at.push(x);
        shape.forEach(([l, r], d) => {
          merged[d] = merged[d]
            ? [Math.min(merged[d][0], l + x), Math.max(merged[d][1], r + x)]
            : [l + x, r + x];
        });
      }
      const centre = (at[0] + at[at.length - 1]) / 2;
      kids.forEach((kid, k) => offset.set(kid, at[k] - centre));
      return [
        [-half, half],
        ...merged.map(([l, r]) => [l - centre, r - centre]),
      ];
    };
    for (const f of forest.fortunes) {
      const shape = outline(f);
      extent.set(f, [
        Math.min(...shape.map(([l]) => l)),
        Math.max(...shape.map(([, r]) => r)),
      ]);
    }
    const widthOf = (f) => extent.get(f)[1] - extent.get(f)[0];
    const total = forest.fortunes.reduce((sum, f) => sum + widthOf(f), 0);
    return { offset, extent, widthOf, total };
  };
  // The frame grows until every tree fits round it, its discs as well.
  const level0 = Math.max(
    forest.fortunes.reduce((sum, f) => sum + slotOf(f), 0) /
      (frame.length * LAYOUT.ringFill),
    2 * largest + LAYOUT.apart,
  );
  const startOf = (level) => level + largest + LAYOUT.ringGap;
  const fits = (level) =>
    shapesFor(startOf(level)).total <= frame.length * LAYOUT.ringFill;
  let level = level0;
  if (!fits(level)) {
    let hi = 2 * level;
    while (!fits(hi)) hi *= 2;
    for (let i = 0; i < 40; i++) {
      const mid = (level + hi) / 2;
      if (fits(mid)) hi = mid;
      else level = mid;
    }
    level = hi;
  }
  const start = startOf(level);
  const { extent, widthOf, total } = shapesFor(start);
  const order = circularOrder(
    forest.fortunes,
    widthOf,
    affinityOf(drawn, links, forest),
    random,
    hints.order ?? [],
  );
  /** Each fortune's sector, and where along the frame its tree wants it. */
  /** @type {Map<string, [number, number]>} */
  const sectors = new Map();
  /** @type {Map<string, number>} */
  const wants = new Map();
  let swept = 0;
  for (const f of order) {
    const next = swept + (widthOf(f) / (total || 1)) * frame.length;
    sectors.set(f, [frame.angleAtLength(swept), frame.angleAtLength(next)]);
    const spare = next - swept - widthOf(f);
    wants.set(f, swept + spare / 2 - extent.get(f)[0]);
    swept = next;
  }
  /** @type {Map<string, { x: number, y: number }>} */
  const places = new Map();
  const { slots } = placeFortunes(order, wants, byId, places, frame, level);
  placeKin(order, slots, forest, inward, links, byId, places, frame);

  /** Where a node's lean is measured from: its place, else its sectors. */
  const angleOf = (id) => {
    const place = places.get(id);
    if (place) return Math.atan2(place.y, place.x);
    for (const f of byId.get(id).fortunes) {
      if (sectors.has(f)) return middle(sectors.get(f));
    }
    return null;
  };
  const skeleton = drawn
    .filter((node) => !node.fortune && !isLeaf(node.id) && !inward.has(node.id))
    .map((node) => node.id);
  // Each tree from its fortune's place, each node on its layer.
  const lay = () => {
    const { offset } = shapesFor(start);
    /**
     * Lays a node's children, `along` the frame from it, each child's whole
     * subtree lifted by `lift` levels; the node at `level`.
     */
    const spread = (id, level, along, lift) => {
      const kids = orderedKids(id);
      if (kids.length === 0) return;
      const row = start + layer.get(kids[0]) + lift;
      // On an arc round the node rather than a straight layer when its
      // children reach far to the side, so the lines spread in direction.
      const deep = row - level;
      const aside = (kid) => offset.get(kid) * row;
      const widest = Math.max(...kids.map((kid) => Math.abs(aside(kid))));
      const radius = Math.max(deep, widest / Math.sin(LAYOUT.spread));
      for (const kid of kids) {
        const rise = Math.sqrt(radius ** 2 - aside(kid) ** 2) - deep;
        const s = along + offset.get(kid);
        places.set(kid, frame.at(frame.angleAtLength(s), row + rise));
        spread(kid, row + rise, s, lift + rise);
      }
    };
    for (const f of order) {
      const at = places.get(f);
      spread(f, level, frame.lengthAt(Math.atan2(at.y, at.x)), 0);
    }
    // A node no fortune reaches stands outside everything, by its fortunes.
    let out = Math.max(
      start,
      ...[...places]
        .filter(([id]) => forest.root.has(id))
        .map(([, p]) => Math.hypot(p.x, p.y)),
    );
    for (const id of skeleton) {
      if (forest.root.has(id)) continue;
      out += 2 * bubbleOf(id) + LAYOUT.gap;
      places.set(id, frame.at(angleOf(id) ?? 0, out));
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
    drawn
      .filter((node) => inBubbles(node.id))
      .map((node) => ({
        id: node.id,
        r: bubbleOf(node.id),
        fixed: node.fortune,
        ...best.get(node.id),
        home: best.get(node.id),
      })),
    links
      .filter((e) => inBubbles(e.from) && inBubbles(e.to))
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

  // Each leaf on the seat round its parent that touches, crosses and hides least.
  seatLeaves(
    [...order, ...skeleton],
    leavesOf,
    seat,
    places,
    byId,
    links.filter((e) => !isLeaf(e.from) && !isLeaf(e.to)),
  );

  const tidy = createLayout({
    random,
    gravity: 0,
    charge: 0,
    home: 1,
    link: 0,
  });
  tidy.set(
    drawn.map((node) => ({
      id: node.id,
      r: node.r,
      ...places.get(node.id),
      home: places.get(node.id),
    })),
  );
  tidy.settle(LAYOUT.tidy);
  for (const body of tidy.nodes()) {
    places.set(body.id, { x: body.x, y: body.y });
  }

  for (const { ref, dx, dy } of hints.nudges ?? []) {
    if (!places.has(ref)) continue;
    const move = (id) => {
      const at = places.get(id);
      places.set(id, { x: at.x + dx, y: at.y + dy });
      for (const child of children.get(id)) move(child);
    };
    move(ref);
  }

  const round = (value) => Math.round(value * 10) / 10;
  return new Map(
    [...places].map(([id, at]) => [id, { x: round(at.x), y: round(at.y) }]),
  );
}

/**
 * The tree the layout draws the map as: each drawn node's parent
 * (`forestOf`, over the lines the page draws). An edge between a node and
 * its parent is a tree edge; any other crosses between trees or branches.
 * For measuring a layout (the `map-layout` skill).
 *
 * @param {ReadonlyArray<{ id: string, fortune: boolean,
 *   fortunes: ReadonlyArray<string> }>} nodes
 * @param {ReadonlyArray<{ from: string, to: string, kind: string,
 *   controls?: boolean }>} edges
 * @returns {Map<string, string>}
 */
export function treeOf(nodes, edges) {
  const { drawn, links } = drawnOf(nodes, edges);
  return forestOf(drawn, links).parent;
}

/**
 * The places the map shows: those `npm run layout` stored, a node the graph
 * gained since put beside a neighbour already placed (in a direction its
 * ref picks, so it does not move from one start to the next), and a
 * fortune with no line nowhere. With nothing stored (the layout never run
 * on this database), the whole map is laid out here, without hints.
 *
 * @param {ReadonlyArray<{ ref: string, r: number, fortune: boolean,
 *   fortunes: ReadonlyArray<string> }>} nodes
 * @param {ReadonlyArray<{ from: string, to: string, kind: string,
 *   controls?: boolean }>} edges
 * @param {ReadonlyMap<string, { x: number, y: number }>} stored
 * @returns {Map<string, { x: number, y: number }>}
 */
export function placesOf(nodes, edges, stored) {
  if (stored.size === 0) {
    return layoutMap(
      nodes.map(({ ref, r, fortune, fortunes }) => ({
        id: ref,
        r,
        fortune,
        fortunes,
      })),
      edges,
    );
  }
  /** @type {Map<string, string[]>} */
  const neighbours = new Map(nodes.map((node) => [node.ref, []]));
  for (const e of edges) {
    neighbours.get(e.from)?.push(e.to);
    neighbours.get(e.to)?.push(e.from);
  }
  const drawn = nodes.filter(
    (node) => !node.fortune || neighbours.get(node.ref).length > 0,
  );
  const radius = new Map(nodes.map((node) => [node.ref, node.r]));
  const places = new Map();
  for (const node of drawn) {
    if (stored.has(node.ref)) places.set(node.ref, stored.get(node.ref));
  }
  let waiting = drawn.filter((node) => !places.has(node.ref));
  while (waiting.length > 0) {
    const left = [];
    for (const node of waiting) {
      const beside = neighbours
        .get(node.ref)
        .filter((other) => places.has(other))
        .sort()[0];
      if (beside === undefined) {
        left.push(node);
        continue;
      }
      const at = places.get(beside);
      const turn = (hashOf(node.ref) / 2 ** 32) * 2 * Math.PI;
      const d = radius.get(beside) + node.r + LAYOUT.leaf;
      places.set(node.ref, {
        x: Math.round((at.x + Math.cos(turn) * d) * 10) / 10,
        y: Math.round((at.y + Math.sin(turn) * d) * 10) / 10,
      });
    }
    if (left.length === waiting.length) break;
    waiting = left;
  }
  return places;
}

/** A string's FNV-1a hash, an unsigned 32-bit integer. */
function hashOf(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  }
  return hash;
}

/**
 * What the map draws: the lines the page draws (`foldFamily`) between
 * known nodes, and every node but a fortune with none of them.
 *
 * @template {{ id: string, fortune: boolean }} N
 * @template {{ from: string, to: string, kind: string }} E
 * @param {ReadonlyArray<N>} nodes
 * @param {ReadonlyArray<E>} edges
 * @returns {{ drawn: N[], links: E[] }}
 */
function drawnOf(nodes, edges) {
  const known = new Set(nodes.map((node) => node.id));
  const links = foldFamily(edges).filter(
    (e) => known.has(e.from) && known.has(e.to) && e.from !== e.to,
  );
  const linked = new Set(links.flatMap((e) => [e.from, e.to]));
  const drawn = nodes.filter((node) => !node.fortune || linked.has(node.id));
  return { drawn, links };
}

/**
 * The frame's shape, and the polar coordinates it gives the plane: a
 * superellipse `|x / aspect|^power + |y|^power = 1`, scaled by a level. A
 * point is a direction (an angle from the centre) and a level; the frame
 * at level 1 holds `area`, so the frame at level `l` holds `area * l²`.
 * Measured on a fine table of directions.
 *
 * @param {number} aspect
 * @param {number} power
 */
export function frameOf(aspect, power) {
  const steps = 2048;
  const full = 2 * Math.PI;
  /** How far the unit frame is from the centre in direction `t`. */
  const reach = (t) =>
    (Math.abs(Math.cos(t) / aspect) ** power +
      Math.abs(Math.sin(t)) ** power) **
    (-1 / power);
  const at1 = (t) => ({
    x: Math.cos(t) * reach(t),
    y: Math.sin(t) * reach(t),
  });
  // Cumulative area swept and length run along the unit frame, by step.
  const areas = [0];
  const lengths = [0];
  for (let i = 0; i < steps; i++) {
    const [t0, t1] = [(i / steps) * full, ((i + 1) / steps) * full];
    const mid = reach((t0 + t1) / 2);
    areas.push(areas[i] + (mid * mid * (t1 - t0)) / 2);
    const [p, q] = [at1(t0), at1(t1)];
    lengths.push(lengths[i] + Math.hypot(q.x - p.x, q.y - p.y));
  }
  const area = areas[steps];
  const length = lengths[steps];
  /** The direction where a cumulative table reaches `value`. */
  const inverse = (table, value) => {
    const span = table[steps];
    const turns = Math.floor(value / span);
    const rest = value - turns * span;
    let lo = 0;
    let hi = steps;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (table[mid] <= rest) lo = mid;
      else hi = mid;
    }
    const part = (rest - table[lo]) / (table[hi] - table[lo] || 1);
    return (turns + (lo + part) / steps) * full;
  };
  /** A cumulative table's value at direction `t`. */
  const along = (table, t) => {
    const turns = Math.floor(t / full);
    const i = ((t - turns * full) / full) * steps;
    const lo = Math.min(steps - 1, Math.floor(i));
    return (
      turns * table[steps] + table[lo] + (i - lo) * (table[lo + 1] - table[lo])
    );
  };
  return {
    area,
    length,
    /** The point in direction `t` at level `level`. */
    at: (t, level) => ({
      x: Math.cos(t) * reach(t) * level,
      y: Math.sin(t) * reach(t) * level,
    }),
    /** The direction that sweeps a share `share` of the frame's area. */
    angleAt: (share) => inverse(areas, share * area),
    /** How far along the unit frame direction `t` is. */
    lengthAt: (t) => along(lengths, t),
    /** The direction at a length `s` along the unit frame. */
    angleAtLength: (s) => inverse(lengths, s),
    /** The outward unit normal of the frame in direction `t`. */
    normal: (t) => {
      const { x, y } = at1(t);
      const nx = (Math.sign(x) * Math.abs(x / aspect) ** (power - 1)) / aspect;
      const ny = Math.sign(y) * Math.abs(y) ** (power - 1);
      const norm = Math.hypot(nx, ny) || 1;
      return { x: nx / norm, y: ny / norm };
    },
  };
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
 * The relatives drawn inside the frame: a fortune's child whose whole
 * subtree is people tied by family lines only (`strokeOf` « family »), and
 * that subtree. A relative who holds something stays in the tree outside.
 *
 * @param {ReadonlyArray<{ id: string, fortune: boolean }>} nodes
 * @param {ReadonlyArray<{ from: string, to: string, kind: string }>} links
 * @param {ReturnType<typeof forestOf>} forest
 * @returns {Set<string>}
 */
function kinOf(nodes, links, forest) {
  const kin = new Set(
    nodes.filter((node) => !node.fortune).map((node) => node.id),
  );
  for (const e of links) {
    if (strokeOf(e) === "family") continue;
    kin.delete(e.from);
    kin.delete(e.to);
  }
  const subtree = (id) => [
    id,
    ...forest.children.get(id).flatMap((child) => subtree(child)),
  ];
  const inward = new Set();
  for (const f of forest.fortunes) {
    for (const child of forest.children.get(f)) {
      const below = subtree(child);
      if (below.every((id) => kin.has(id))) {
        for (const id of below) inward.add(id);
      }
    }
  }
  return inward;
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
 * The fortunes round the frame. Without hints: starting from the largest
 * first, a stretch of the order reversed whenever that brings tied
 * fortunes closer (each tie weighted by how far apart their sectors'
 * middles are). With hints: their order, each fortune they do not name
 * put where it ties best.
 *
 * @param {string[]} fortunes
 * @param {(f: string) => number} width A fortune's sector, in any unit.
 * @param {Map<string, Map<string, number>>} ties
 * @param {() => number} random
 * @param {ReadonlyArray<string>} hinted
 * @returns {string[]}
 */
function circularOrder(fortunes, width, ties, random, hinted) {
  const cost = (order) => {
    const total = order.reduce((sum, f) => sum + width(f), 0) || 1;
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
  const bySize = (a, b) => width(b) - width(a) || (a < b ? -1 : 1);
  const present = new Set(fortunes);
  if (hinted.some((f) => present.has(f))) {
    let order = [...new Set(hinted)].filter((f) => present.has(f));
    const named = new Set(order);
    for (const f of fortunes.filter((f) => !named.has(f)).sort(bySize)) {
      let best = null;
      for (let i = 0; i <= order.length; i++) {
        const next = [...order.slice(0, i), f, ...order.slice(i)];
        const value = cost(next);
        if (best === null || value < best.value) best = { next, value };
      }
      order = best.next;
    }
    return order;
  }
  let order = [...fortunes].sort(bySize);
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
 * Places the fortunes on the frame at `level`, each where its tree wants it
 * (a length along the unit frame), pushed apart along the frame until
 * their discs fit. Returns each fortune's slot: how much of the frame is
 * its own, half the way to either neighbour.
 *
 * @param {string[]} order
 * @param {Map<string, number>} wants
 * @param {Map<string, { r: number }>} byId
 * @param {Map<string, { x: number, y: number }>} places Filled.
 * @param {ReturnType<typeof frameOf>} frame
 * @param {number} level
 * @returns {{ slots: Map<string, number> }}
 */
function placeFortunes(order, wants, byId, places, frame, level) {
  const padding = LAYOUT.apart;
  const radiusOf = (f) => byId.get(f).r;
  const around = frame.length * level;
  const at = order.map((f) => wants.get(f) * level);
  for (let round = 0; round < 500 && order.length > 1; round++) {
    for (let i = 0; i < order.length; i++) {
      const j = (i + 1) % order.length;
      const gap = (((at[j] - at[i]) % around) + around) % around;
      const need = radiusOf(order[i]) + radiusOf(order[j]) + padding;
      if (gap < need) {
        at[i] -= (need - gap) / 2;
        at[j] += (need - gap) / 2;
      }
    }
  }
  /** @type {Map<string, number>} */
  const slots = new Map();
  order.forEach((f, i) => {
    places.set(f, frame.at(frame.angleAtLength(at[i] / level), level));
    const next =
      (((at[(i + 1) % order.length] - at[i]) % around) + around) % around ||
      around;
    const back =
      (((at[i] - at[(i - 1 + order.length) % order.length]) % around) +
        around) %
        around || around;
    slots.set(f, (next + back) / 2);
  });
  return { slots };
}

/**
 * Places the relatives inside the frame, under their fortune, a row per
 * generation (`parent_of` a row further in, a spouse or a sibling the same
 * row; the fortune's own parents first, its children after), each row as
 * wide as the fortune's slot of the frame, wrapped when it holds more.
 * Within a row, each relative sits under the mean of its relatives in the
 * other rows and the other fortunes it is kin to, over a few sweeps, so
 * their lines cross as little as they can. A relative kin to the fortune
 * next on the frame as well (a daughter married to the neighbour) sits
 * between the two, so the family line runs from one to the other through
 * them.
 *
 * @param {string[]} order
 * @param {Map<string, number>} slots
 * @param {ReturnType<typeof forestOf>} forest
 * @param {Set<string>} inward
 * @param {ReadonlyArray<{ from: string, to: string, kind: string }>} links
 * @param {Map<string, { r: number }>} byId
 * @param {Map<string, { x: number, y: number }>} places Filled.
 * @param {ReturnType<typeof frameOf>} frame
 */
function placeKin(order, slots, forest, inward, links, byId, places, frame) {
  /** @type {Map<string, { to: string, step: number }[]>} */
  const ties = new Map();
  for (const e of links) {
    if (strokeOf(e) !== "family") continue;
    const step = e.kind === "parent_of" || e.kind === "member_of" ? 1 : 0;
    if (!ties.has(e.from)) ties.set(e.from, []);
    if (!ties.has(e.to)) ties.set(e.to, []);
    ties
      .get(e.from)
      .push({ to: e.to, step: e.kind === "member_of" ? -step : step });
    ties
      .get(e.to)
      .push({ to: e.from, step: e.kind === "member_of" ? step : -step });
  }
  for (const f of order) {
    const kin = [];
    const walk = (id) => {
      for (const child of forest.children.get(id)) {
        if (!inward.has(child)) continue;
        kin.push(child);
        walk(child);
      }
    };
    walk(f);
    if (kin.length === 0) continue;
    const mine = new Set([f, ...kin]);
    // Generations from the fortune's, along family lines within its own.
    const generation = new Map([[f, 0]]);
    const queue = [f];
    for (let i = 0; i < queue.length; i++) {
      for (const { to, step } of ties.get(queue[i]) ?? []) {
        if (!mine.has(to) || generation.has(to)) continue;
        generation.set(to, generation.get(queue[i]) + step);
        queue.push(to);
      }
    }
    for (const id of kin) if (!generation.has(id)) generation.set(id, 1);
    const at = places.get(f);
    const out = frame.normal(Math.atan2(at.y, at.x));
    const across = { x: -out.y, y: out.x };
    const index = order.indexOf(f);
    const neighbours = new Set([
      order[(index + 1) % order.length],
      order[(index - 1 + order.length) % order.length],
    ]);
    neighbours.delete(f);
    const step = 2 * Math.max(...kin.map((id) => byId.get(id).r)) + LAYOUT.kin;
    const perRow = Math.max(LAYOUT.kinRow, Math.floor(slots.get(f) / step));
    /** How far across the slot a point is, the fortune at 0. */
    const across0 = (p) => (p.x - at.x) * across.x + (p.y - at.y) * across.y;
    /** Where each relative sits across the slot, the fortune at 0. */
    const side = new Map([[f, 0]]);
    for (const g of order) if (g !== f) side.set(g, across0(places.get(g)));
    // A relative kin to the next fortune too sits between the two, a row
    // further in than the first, so its lines to that row slant; first.
    const bridges = new Set();
    for (const id of kin) {
      const bridge = (ties.get(id) ?? []).find(({ to }) => neighbours.has(to));
      if (!bridge) continue;
      const there = places.get(bridge.to);
      const mid = { x: (at.x + there.x) / 2, y: (at.y + there.y) / 2 };
      const inner = frame.normal(Math.atan2(mid.y, mid.x));
      // Never past halfway to the centre, however small the frame.
      const reach = Math.min(
        Math.max(byId.get(f).r, byId.get(bridge.to).r) + 2 * step,
        Math.hypot(mid.x, mid.y) / 2,
      );
      const place = { x: mid.x - inner.x * reach, y: mid.y - inner.y * reach };
      places.set(id, place);
      side.set(id, across0(place));
      bridges.add(id);
    }
    const rank = (g) => (g >= 1 ? g : 100 - g);
    const rowed = kin.filter((id) => !bridges.has(id));
    const gens = [...new Set(rowed.map((id) => generation.get(id)))].sort(
      (a, b) => rank(a) - rank(b),
    );
    let rows = gens.map((g) =>
      rowed.filter((id) => generation.get(id) === g).sort(),
    );
    const spread = () => {
      for (const row of rows) {
        row.forEach((id, k) => {
          const width = Math.min(row.length, perRow);
          side.set(id, ((k % perRow) - (width - 1) / 2) * step);
        });
      }
    };
    spread();
    for (let sweep = 0; sweep < 4; sweep++) {
      rows = rows.map((row) => {
        const mean = (id) => {
          const near = (ties.get(id) ?? [])
            .filter(({ to }) => side.has(to) && to !== id)
            .map(({ to }) => side.get(to));
          return near.length > 0
            ? near.reduce((sum, v) => sum + v, 0) / near.length
            : side.get(id);
        };
        const want = new Map(row.map((id) => [id, mean(id)]));
        return [...row].sort(
          (a, b) => want.get(a) - want.get(b) || (a < b ? -1 : 1),
        );
      });
      spread();
    }
    let depth = byId.get(f).r;
    for (const row of rows) {
      for (let first = 0; first < row.length; first += perRow) {
        depth += step;
        for (const id of row.slice(first, first + perRow)) {
          places.set(id, {
            x: at.x - out.x * depth + across.x * side.get(id),
            y: at.y - out.y * depth + across.y * side.get(id),
          });
        }
      }
    }
  }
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
 * Seats each node's leaves round it, one by one, each on the seat of the
 * node's sunflower that costs least: a seat costs 1000 for each disc its
 * own touches, 10 for each line its line crosses, 1 for each disc its line
 * passes over and each line that passes over it, and a little for how far
 * out it is. A leaf seated is a disc and a line the next ones avoid.
 *
 * @param {string[]} hubs The nodes with leaves, in the order they seat them.
 * @param {(id: string) => string[]} leavesOf
 * @param {(id: string, k: number) => number} seat How far the k-th seat is.
 * @param {Map<string, { x: number, y: number }>} places Filled.
 * @param {Map<string, { r: number }>} byId
 * @param {ReadonlyArray<{ from: string, to: string }>} links Between nodes
 *   already placed.
 */
function seatLeaves(hubs, leavesOf, seat, places, byId, links) {
  const golden = Math.PI * (3 - Math.sqrt(5));
  /** @type {{ id: string, x: number, y: number, r: number }[]} */
  const discs = [...places].map(([id, at]) => ({
    id,
    ...at,
    r: byId.get(id).r,
  }));
  /** @type {{ a: string, b: string, p: { x: number, y: number },
    q: { x: number, y: number } }[]} */
  const lines = links.map((e) => ({
    a: e.from,
    b: e.to,
    p: places.get(e.from),
    q: places.get(e.to),
  }));
  for (const id of hubs) {
    const leaves = leavesOf(id).sort();
    if (leaves.length === 0) continue;
    const at = places.get(id);
    const out = Math.atan2(at.y, at.x);
    const taken = new Set();
    const tries = Math.ceil(leaves.length * LAYOUT.spare * LAYOUT.seats) + 8;
    for (const leaf of leaves) {
      const r = byId.get(leaf).r;
      let best = null;
      for (let k = 0; k < tries; k++) {
        if (taken.has(k)) continue;
        const d = seat(id, k);
        const u = out + k * golden;
        const place = { x: at.x + Math.cos(u) * d, y: at.y + Math.sin(u) * d };
        let cost = k / tries;
        for (const disc of discs) {
          if (disc.id === id) continue;
          const apart = Math.hypot(disc.x - place.x, disc.y - place.y);
          if (apart < disc.r + r + LAYOUT.padding / 2) cost += 1000;
          else if (nearest(at, place, disc) < disc.r) cost += 1;
        }
        if (best !== null && cost >= best.cost) continue;
        for (const line of lines) {
          if (nearest(line.p, line.q, place) < r) cost += 1;
          if (line.a === id || line.b === id) continue;
          if (crosses(at, place, line.p, line.q)) cost += 10;
        }
        if (best === null || cost < best.cost) best = { cost, k, place };
      }
      taken.add(best.k);
      places.set(leaf, best.place);
      discs.push({ id: leaf, ...best.place, r });
      lines.push({ a: id, b: leaf, p: at, q: best.place });
    }
  }
}

/** How far the point r is from the segment from p to q. */
function nearest(p, q, r) {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const length = dx * dx + dy * dy || 1;
  const t = Math.max(
    0,
    Math.min(1, ((r.x - p.x) * dx + (r.y - p.y) * dy) / length),
  );
  return Math.hypot(p.x + t * dx - r.x, p.y + t * dy - r.y);
}

/** Whether the segments from p to q and from r to s cross. */
function crosses(p, q, r, s) {
  return side(p, q, r) * side(p, q, s) < 0 && side(r, s, p) * side(r, s, q) < 0;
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
