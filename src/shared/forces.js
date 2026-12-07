/**
 * A force-directed layout, the map's own (no dependency, CLAUDE.md rule
 * 17): nodes push each other away, links pull their ends to a length, a weak
 * gravity keeps the whole near the origin, a node given a home is held near
 * it, and nodes never overlap. Pure and
 * driven tick by tick; the server runs it to rest once per graph
 * (`layoutMap`, src/shared/layout.js), with a seeded `random`, so every visitor
 * sees the same map.
 *
 * The scheme is the usual one (velocity Verlet with friction, a heat
 * `alpha` that cools at each tick and scales every force): the layout moves
 * a lot at first, then settles, and warms up again when the graph changes.
 */

/**
 * The forces' defaults, overridable by `createLayout`.
 *
 * - `charge`: how hard two nodes repel (divided by their squared distance).
 * - `gravity`: the pull towards the origin, by distance.
 * - `home`: the pull of a node towards its home, when it has one, by
 *   distance.
 * - `link`: the stiffness of a link.
 * - `collide`: how much of an overlap is undone at each tick.
 * - `padding`: the gap kept between two nodes' edges.
 * - `friction`: the share of its speed a node loses at each tick.
 * - `cooling`: the share of the heat lost at each tick (about 300 ticks
 *   from 1 to `rest`).
 * - `rest`: the heat under which the layout stops.
 * - `rewarm`: the heat a change of the graph brings the layout back to.
 * - `length`: a link's length when it names none.
 */
export const FORCES = Object.freeze({
  charge: 500,
  gravity: 0.05,
  home: 0.1,
  link: 0.5,
  collide: 0.7,
  padding: 6,
  friction: 0.4,
  cooling: 0.0228,
  rest: 0.001,
  rewarm: 0.6,
  length: 80,
});

/**
 * A node as the layout is given it: its id and radius, where to put it if it
 * is new (otherwise next to a linked node already placed), whether it
 * stays there (a fixed node pushes and pulls the others, and never moves),
 * and the home it is held near, if any.
 *
 * @typedef {object} LayoutNode
 * @property {string} id
 * @property {number} r
 * @property {number} [x]
 * @property {number} [y]
 * @property {boolean} [fixed]
 * @property {{ x: number, y: number }} [home]
 */

/**
 * A link between two nodes' ids, with its rest length.
 *
 * @typedef {object} LayoutLink
 * @property {string} source
 * @property {string} target
 * @property {number} [length]
 */

/**
 * A node as the layout moves it.
 *
 * @typedef {object} Body
 * @property {string} id
 * @property {number} r
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {boolean} fixed
 * @property {{ x: number, y: number } | null} home
 */

/**
 * Creates a layout, empty until `set` gives it a graph.
 *
 * @param {Partial<typeof FORCES> & { random?: () => number }} [options]
 *   `random` as `Math.random` (where a new node lands, how a tie is
 *   broken); `seededRandom` makes the layout the same on every run.
 */
export function createLayout({ random = Math.random, ...overrides } = {}) {
  const forces = { ...FORCES, ...overrides };
  /** @type {Map<string, Body>} */
  const bodies = new Map();
  /** @type {Array<{ source: Body, target: Body, length: number }>} */
  let links = [];
  let heat = 0;

  /** A small random offset, so that no two nodes start on the same spot. */
  const jitter = (scale) => (random() - 0.5) * scale;

  return {
    /** How much the layout still moves: 0 at rest, 1 when it starts. */
    get alpha() {
      return heat;
    },

    /** Whether the layout still moves. */
    get moving() {
      return heat >= forces.rest;
    },

    /**
     * Gives the layout its graph. A node it already had stays where it is;
     * a new one lands where it says, or next to a linked node already
     * placed, or somewhere near the origin. A link to an unknown node is
     * ignored. The layout warms up again.
     *
     * @param {Iterable<LayoutNode>} nodes
     * @param {Iterable<LayoutLink>} [edges]
     */
    set(nodes, edges = []) {
      const given = new Map([...nodes].map((node) => [node.id, node]));
      for (const id of bodies.keys()) {
        if (!given.has(id)) bodies.delete(id);
      }
      /** @type {LayoutNode[]} */
      let waiting = [];
      for (const node of given.values()) {
        const body = bodies.get(node.id);
        if (body) {
          body.r = node.r;
          body.fixed = node.fixed === true;
          body.home = node.home ?? null;
        } else waiting.push(node);
      }
      const added = waiting.length;
      const edgeList = [...edges];
      const spread = 40 * Math.sqrt(given.size);
      const place = (node, x, y) =>
        bodies.set(node.id, {
          id: node.id,
          r: node.r,
          x,
          y,
          vx: 0,
          vy: 0,
          fixed: node.fixed === true,
          home: node.home ?? null,
        });
      const anchorOf = (node) =>
        edgeList
          .map((e) =>
            e.source === node.id
              ? e.target
              : e.target === node.id
                ? e.source
                : null,
          )
          .map((id) => id != null && bodies.get(id))
          .find(Boolean);

      // In passes, so a chain of new nodes unrolls from the one placed node
      // it hangs from, each next to the one before.
      while (waiting.length > 0) {
        const left = [];
        for (const node of waiting) {
          const anchor = anchorOf(node);
          if (node.fixed && node.x != null && node.y != null) {
            place(node, node.x, node.y);
          } else if (node.x != null && node.y != null) {
            place(node, node.x + jitter(1), node.y + jitter(1));
          } else if (anchor) {
            place(
              node,
              anchor.x + jitter(forces.length),
              anchor.y + jitter(forces.length),
            );
          } else left.push(node);
        }
        // Nothing placed hangs from a placed node: one lands anywhere, and
        // the others may hang from it.
        if (left.length === waiting.length) {
          const [first, ...rest] = left;
          place(first, jitter(spread), jitter(spread));
          waiting = rest;
        } else waiting = left;
      }
      links = edgeList.flatMap((e) => {
        const source = bodies.get(e.source);
        const target = bodies.get(e.target);
        if (!source || !target || source === target) return [];
        return [{ source, target, length: e.length ?? forces.length }];
      });
      heat = Math.max(heat, added > 0 ? 1 : forces.rewarm);
    },

    /**
     * Moves the layout one step, and says whether it still moves.
     *
     * @returns {boolean}
     */
    tick() {
      if (heat < forces.rest) return false;
      heat -= heat * forces.cooling;
      const all = [...bodies.values()];

      /** How many links each node has, to share a link's pull. */
      const degree = new Map();
      for (const { source, target } of links) {
        degree.set(source, (degree.get(source) ?? 0) + 1);
        degree.set(target, (degree.get(target) ?? 0) + 1);
      }
      for (const { source, target, length } of links) {
        let dx = target.x + target.vx - source.x - source.vx || jitter(1e-6);
        let dy = target.y + target.vy - source.y - source.vy || jitter(1e-6);
        const distance = Math.hypot(dx, dy);
        const pull = ((distance - length) / distance) * heat * forces.link;
        dx *= pull;
        dy *= pull;
        // The busier end moves less: a hub is not dragged by each leaf; a
        // fixed end not at all.
        const share = target.fixed
          ? 0
          : source.fixed
            ? 1
            : degree.get(source) / (degree.get(source) + degree.get(target));
        target.vx -= dx * share;
        target.vy -= dy * share;
        source.vx += dx * (1 - share);
        source.vy += dy * (1 - share);
      }

      for (let i = 0; i < all.length; i++) {
        const a = all[i];
        for (let j = i + 1; j < all.length; j++) {
          const b = all[j];
          const dx = b.x - a.x || jitter(1e-6);
          const dy = b.y - a.y || jitter(1e-6);
          // Repulsion is bounded at contact: two nodes starting on top of
          // each other must not be flung across the screen.
          const contact = a.r + b.r;
          const squared = Math.max(dx * dx + dy * dy, contact * contact);
          const push = (forces.charge * heat) / squared;
          a.vx -= dx * push;
          a.vy -= dy * push;
          b.vx += dx * push;
          b.vy += dy * push;

          const distance = Math.hypot(dx, dy);
          const overlap = a.r + b.r + forces.padding - distance;
          if (overlap > 0 && !(a.fixed && b.fixed)) {
            const shove = (overlap / distance) * forces.collide;
            const share = a.fixed ? 0 : b.fixed ? 1 : 0.5;
            a.x -= dx * shove * share;
            a.y -= dy * shove * share;
            b.x += dx * shove * (1 - share);
            b.y += dy * shove * (1 - share);
          }
        }
      }

      for (const body of all) {
        if (body.fixed) {
          body.vx = 0;
          body.vy = 0;
          continue;
        }
        body.vx -= body.x * forces.gravity * heat;
        body.vy -= body.y * forces.gravity * heat;
        if (body.home) {
          body.vx += (body.home.x - body.x) * forces.home * heat;
          body.vy += (body.home.y - body.y) * forces.home * heat;
        }
        body.vx *= 1 - forces.friction;
        body.vy *= 1 - forces.friction;
        body.x += body.vx;
        body.y += body.vy;
      }
      return heat >= forces.rest;
    },

    /**
     * Runs the layout until it rests, or for `most` ticks at most.
     *
     * @param {number} [most]
     * @returns {number} The ticks run.
     */
    settle(most = 1000) {
      let ticks = 0;
      while (ticks < most && this.tick()) ticks++;
      return ticks;
    },

    /**
     * Where a node is, or undefined when the layout does not have it.
     *
     * @param {string} id
     * @returns {Readonly<Body> | undefined}
     */
    get(id) {
      return bodies.get(id);
    },

    /**
     * Every node, where it is.
     *
     * @returns {IterableIterator<Readonly<Body>>}
     */
    nodes() {
      return bodies.values();
    },
  };
}

/**
 * A seeded stand-in for `Math.random` (mulberry32): the same seed gives the
 * same numbers, so a layout run twice on the same graph lands the same.
 *
 * @param {number} seed
 * @returns {() => number} Numbers in [0, 1).
 */
export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
