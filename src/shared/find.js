import { CATEGORIES, isCategory } from "./categories.js";
import { EDGE_KINDS } from "./edge-kinds.js";
import { STROKES, byImportance, edgeKey, strokeOf } from "./map.js";
import { fold } from "./text.js";

/**
 * Finding and sharing on the map (docs/DESIGN.md § Finding and sharing):
 * the search over the graph the page has loaded, what a node's URL says
 * when it is shared, and which nodes and lines the filters light. Pure, so
 * the server words the preview as the page words its title.
 */

/** The site's own name, title and description, when no node is named. */
export const SITE = Object.freeze({
  name: "Tres Comas",
  description:
    "Ce que possèdent les milliardaires français, lien par lien : médias, marques, clubs, châteaux, fondations. Chaque fait avec sa source et la date de sa vérification.",
});

/** The path a node is shared at: `/e/<ref>`. */
export const NODE_PATH = "/e/";

/**
 * The path of a node's page.
 *
 * @param {string} ref
 * @returns {string}
 */
export function pathOf(ref) {
  return NODE_PATH + encodeURIComponent(ref);
}

/**
 * The node a path names (`/e/<ref>`, a trailing slash allowed), or null.
 *
 * @param {string} pathname As the URL has it, encoded.
 * @returns {string | null}
 */
export function refOfPath(pathname) {
  if (!pathname.startsWith(NODE_PATH)) return null;
  const encoded = pathname.slice(NODE_PATH.length).replace(/\/$/, "");
  if (encoded === "" || encoded.includes("/")) return null;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
}

/**
 * The nodes whose name matches what was typed, ignoring accents and case
 * (`fold`): a name starting with it first, then a name with a word starting
 * with it, then a name holding it anywhere; within each, by importance
 * (`byImportance`).
 *
 * @template {{ label: string, fortune: boolean, r: number, level: number }} N
 * @param {Iterable<N>} nodes
 * @param {string} typed
 * @param {{ limit?: number }} [options]
 * @returns {N[]}
 */
export function searchNodes(nodes, typed, { limit = 8 } = {}) {
  const wanted = fold(typed).trim().replace(/\s+/g, " ");
  if (wanted === "") return [];
  const found = [];
  for (const node of nodes) {
    const name = fold(node.label);
    const at = name.indexOf(wanted);
    if (at === -1) continue;
    let rank = 2;
    if (at === 0) rank = 0;
    else if (new RegExp(`[^\\p{L}\\p{N}]${escaped(wanted)}`, "u").test(name)) {
      rank = 1;
    }
    found.push({ node, rank });
  }
  return found
    .sort((a, b) => a.rank - b.rank || byImportance(a.node, b.node))
    .slice(0, limit)
    .map(({ node }) => node);
}

/**
 * A text with the characters a regular expression gives a meaning escaped.
 *
 * @param {string} text
 */
function escaped(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * A list in French: « A », « A et B », « A, B et C ».
 *
 * @param {ReadonlyArray<string>} items
 * @returns {string}
 */
export function frenchList(items) {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} et ${items.at(-1)}`;
}

/**
 * Whether something holds a node: an edge into it whose kind hands it to
 * its holder (`EDGE_KINDS`: an ownership, never a board seat or a tie of
 * family), so its page may ask who owns it.
 *
 * @param {string} ref
 * @param {Iterable<{ to: string, kind: string }>} edges
 * @returns {boolean}
 */
export function isOwned(ref, edges) {
  for (const edge of edges) {
    const kind = EDGE_KINDS[edge.kind];
    if (
      edge.to === ref &&
      kind?.holder === "from" &&
      kind.belongs !== "never"
    ) {
      return true;
    }
  }
  return false;
}

/**
 * What a node's page says of it when it is shared, in French: the question
 * it answers (« Qui possède Le Monde ? » for what something owns, « Que
 * possède Personne Un ? » for a fortune; a relative is owned by nobody, so
 * their page asks nothing), the page's title, and a description naming the
 * fortunes whose map holds it. Without a node, the site's own.
 *
 * @param {{ ref: string, label: string, fortune: boolean,
 *   fortunes: ReadonlyArray<string> } | null} node
 * @param {{ labelOf: (ref: string) => string | undefined, owned: boolean }}
 *   context `labelOf` names a fortune; `owned` is `isOwned` of the node.
 * @returns {{ heading: string, title: string, description: string }}
 */
export function previewOf(node, { labelOf, owned }) {
  if (!node) {
    return {
      heading: SITE.name,
      title: SITE.name,
      description: SITE.description,
    };
  }
  let heading = node.label;
  if (node.fortune) heading = `Que possède ${node.label} ?`;
  else if (owned) heading = `Qui possède ${node.label} ?`;
  const homes = node.fortunes
    .filter((ref) => ref !== node.ref)
    .map(labelOf)
    .filter((label) => label != null);
  const where =
    node.fortune || homes.length === 0
      ? `${node.label}, sur la carte des milliardaires`
      : `${node.label}, sur la carte de ${frenchList(homes)}`;
  return {
    heading,
    title: `${heading} · ${SITE.name}`,
    description: `${where} : chaque lien avec sa source et la date de sa vérification.`,
  };
}

/**
 * What the filters ask: a category of node, a stroke of line (`STROKES`),
 * a site the line's sources are on; "" asks for any.
 *
 * @typedef {{ category: string, stroke: string, site: string }} Filters
 */

/** Filters that ask for nothing. */
export const NO_FILTERS = Object.freeze({ category: "", stroke: "", site: "" });

/**
 * Which nodes and lines the filters light; the page dims the rest rather
 * than hide it, so the map keeps its shape. A line is lit when it is of the
 * stroke and the site asked, and touches a node lit; a node is lit when it
 * is of the category asked, and touches a line lit. A filter that asks
 * nothing lets everything through, so the site alone lights its lines and
 * their ends, the category alone its nodes and their lines.
 *
 * @param {Iterable<{ ref: string, category: string | null }>} nodes
 * @param {Iterable<{ from: string, to: string, kind: string,
 *   controls?: boolean, sites: ReadonlyArray<string> }>} edges
 * @param {Filters} filters
 * @returns {{ nodes: Set<string>, edges: Set<string> } | null} The refs
 *   and the keys (`edgeKey`) lit; null when no filter asks anything.
 */
export function litOf(nodes, edges, { category, stroke, site }) {
  if (!category && !stroke && !site) return null;
  const ofCategory = new Set();
  for (const node of nodes) {
    if (!category || node.category === category) ofCategory.add(node.ref);
  }
  const lit = { nodes: new Set(), edges: new Set() };
  for (const edge of edges) {
    if (stroke && strokeOf(edge) !== stroke) continue;
    if (site && !edge.sites.includes(site)) continue;
    const ends = [edge.from, edge.to].filter((ref) => ofCategory.has(ref));
    if (ends.length === 0) continue;
    lit.edges.add(edgeKey(edge));
    for (const ref of stroke || site ? ends : []) lit.nodes.add(ref);
  }
  if (!stroke && !site) lit.nodes = ofCategory;
  return lit;
}

/**
 * The categories the nodes have, each with how many nodes, in the order of
 * `CATEGORIES`, for the filter by category.
 *
 * @param {Iterable<{ category: string | null }>} nodes
 * @returns {Array<{ code: string, label: string, count: number }>}
 */
export function categoriesOf(nodes) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const { category } of nodes) {
    if (isCategory(category)) {
      counts.set(category, (counts.get(category) ?? 0) + 1);
    }
  }
  return Object.entries(CATEGORIES)
    .filter(([code]) => counts.has(code))
    .map(([code, { label }]) => ({ code, label, count: counts.get(code) }));
}

/**
 * The strokes the lines have, each with how many lines, in the order of
 * `STROKES`, for the filter by kind of line.
 *
 * @param {Iterable<{ kind: string, controls?: boolean }>} edges
 * @returns {Array<{ code: string, label: string, count: number }>}
 */
export function strokesOf(edges) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const edge of edges) {
    const stroke = strokeOf(edge);
    counts.set(stroke, (counts.get(stroke) ?? 0) + 1);
  }
  return Object.entries(STROKES)
    .filter(([code]) => counts.has(code))
    .map(([code, { label }]) => ({ code, label, count: counts.get(code) }));
}
