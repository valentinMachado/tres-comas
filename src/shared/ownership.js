import { EDGE_KINDS } from "./edge-kinds.js";

/**
 * Whose a thing is, worked out by walking the graph's edges upward: from a
 * possession to its holder, from a holding to its owner, from a person to
 * their family, until a fortune is reached. The answer to a question is never
 * stored (management/design-donnees.md); it is this walk. Pure, so the server
 * draws questions with it and the page can follow a chain in the mindmap.
 *
 * Which edges lead upward, and when they make a thing belong, is the
 * `holder` and `belongs` of each kind in `EDGE_KINDS`.
 */

/**
 * An edge as the walk reads it: its two ends (any id, as long as they compare
 * with `===`), its kind, and whether the holder controls the held.
 *
 * @typedef {object} GraphEdge
 * @property {number | string} from
 * @property {number | string} to
 * @property {string} kind
 * @property {boolean | number} [controls]
 */

/**
 * The fortunes a thing leads up to, each with the chain of edges that leads
 * there, shortest first found, in order from the thing upward.
 *
 * The walk stops at the first fortune on a path: a fortune is an answer, not
 * a step towards another one. A kinship edge is followed only from the thing
 * itself (a relative belongs to the family; the relatives of an owner do not
 * own what the owner owns).
 *
 * The caller chooses the edges: for an answer, the showable ones still
 * current. The walk then follows only the edges that make a thing belong
 * (`belongs`: an owner's edge only when it controls). With `linked`, it
 * follows every edge, a minority share or a board seat included: the fortunes
 * linked to the thing in any way, which a question never offers as a wrong
 * answer.
 *
 * @template {GraphEdge} E
 * @param {number | string} start The thing asked about.
 * @param {Iterable<E>} edges
 * @param {(id: number | string) => boolean} isFortune
 * @param {{ linked?: boolean }} [options]
 * @returns {Map<number | string, E[]>} Each fortune reached, with its chain.
 */
export function fortunesOf(start, edges, isFortune, { linked = false } = {}) {
  /** @type {Map<number | string, E[]>} */
  const touching = new Map();
  for (const edge of edges) {
    const kind = EDGE_KINDS[edge.kind];
    if (!kind) continue;
    if (!linked) {
      if (kind.belongs === "never") continue;
      if (kind.belongs === "controls" && !edge.controls) continue;
    }
    for (const end of [edge.from, edge.to]) {
      if (!touching.has(end)) touching.set(end, []);
      touching.get(end).push(edge);
    }
  }

  /** @type {Map<number | string, E[]>} */
  const reached = new Map();
  const seen = new Set([start]);
  /** @type {Array<[number | string, E[]]>} */
  let frontier = [[start, []]];
  while (frontier.length > 0) {
    /** @type {Array<[number | string, E[]]>} */
    const next = [];
    for (const [node, chain] of frontier) {
      for (const edge of touching.get(node) ?? []) {
        const up = holderOf(edge, node, node === start);
        if (up === undefined || seen.has(up)) continue;
        seen.add(up);
        const longer = [...chain, edge];
        if (isFortune(up)) reached.set(up, longer);
        else next.push([up, longer]);
      }
    }
    frontier = next;
  }
  return reached;
}

/**
 * The end of an edge that `node` belongs to, or `undefined` when the edge
 * does not lead upward from it.
 *
 * @param {GraphEdge} edge
 * @param {number | string} node
 * @param {boolean} fromStart Whether `node` is the thing asked about.
 * @returns {number | string | undefined}
 */
function holderOf(edge, node, fromStart) {
  switch (EDGE_KINDS[edge.kind].holder) {
    case "from":
      return edge.to === node ? edge.from : undefined;
    case "to":
      return edge.from === node ? edge.to : undefined;
    case "kin":
      if (!fromStart) return undefined;
      return edge.from === node ? edge.to : edge.from;
  }
  return undefined;
}
