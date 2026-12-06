import { CATEGORIES } from "/shared/categories.js";
import { EDGE_KINDS } from "/shared/edge-kinds.js";
import {
  frenchAmount,
  frenchDate,
  frenchFigure,
  frenchPeriod,
  frenchShare,
  wikidataUrl,
} from "/shared/format.js";
import { STROKES, edgeKey, strokeOf, swatchOf } from "/shared/map.js";
import { CURRENCIES, MEASURES } from "/shared/measures.js";
import { citeView, creditView, h, outLink, sourcesView } from "./dom.js";

/**
 * What the panel says of a node or an edge of the map, from its detail
 * (`/api/map/node`, `/api/map/edge`, docs/API.md): every fact with its
 * sources as links, numbered beside the values when there are several, when
 * each was published and checked, and the image's credit.
 */

/**
 * What the panel needs of the map around the item it shows.
 *
 * @typedef {object} PanelContext
 * @property {(ref: string) => import("/shared/map.js").MapNode | undefined} node
 * @property {(ref: string) => import("/shared/map.js").MapEdge[]} edgesOf
 *   The edges touching a node.
 * @property {(item: { node?: string, edge?: string, link?: string }) => void} select
 * @property {string} site The site lit, or "".
 * @property {(site: string) => void} light
 */

/**
 * The panel of a node: name, category, description, image with its credit,
 * its fortune's facts when it is one, its figures, its links, its Wikidata
 * page.
 *
 * @param {import("../../src/server/map.js").NodeDetail} node
 * @param {PanelContext} context
 */
export function nodePanel(node, context) {
  const { fortune, image } = node;
  const shown = context.node(node.ref);
  const links = context.edgesOf(node.ref);
  const wikidata = wikidataUrl(node.ref);
  const homes = (shown?.fortunes ?? []).filter((ref) => ref !== node.ref);
  return [
    image &&
      h(
        "figure",
        {},
        h("img", {
          src: image.url,
          alt: node.label,
          loading: "lazy",
          onerror: (event) => event.currentTarget.closest("figure")?.remove(),
        }),
        h("figcaption", {}, creditView(image)),
      ),
    h(
      "span",
      {
        class: `category swatch-${swatchOf({ fortune: Boolean(fortune), category: node.category })}`,
      },
      fortune ? "Fortune" : (CATEGORIES[node.category]?.label ?? "Pas classé"),
    ),
    h("h2", {}, node.label),
    node.description && h("p", { class: "description" }, node.description),
    fortune && [
      h(
        "p",
        {},
        "Au classement : ",
        h("strong", {}, fortune.label),
        fortune.foreign && h("em", { class: "badge" }, "étranger"),
      ),
      amountOf(fortune.estimate) &&
        h(
          "p",
          {},
          `Estimée à ${amountOf(fortune.estimate)}`,
          citeView(fortune.estimate.sources, amountField(fortune.estimate)),
          ` (${rankingOf(fortune.estimate)}). `,
          sourcesView(fortune.estimate.sources),
        ),
      h(
        "p",
        {},
        sourcesView(
          fortune.sources,
          "Retenue d'après la source",
          "Retenue d'après les sources",
        ),
      ),
      h(
        "p",
        {},
        fortune.possessions === 0
          ? "Rien dans la base pour l'instant : la curation n'est pas encore passée par là."
          : `${fortune.possessions} possession${fortune.possessions > 1 ? "s" : ""} dans la base.`,
      ),
    ],
    figuresView(node.figures),
    homes.length > 0 && [
      h("h3", {}, homes.length > 1 ? "Ses fortunes" : "Sa fortune"),
      h(
        "ul",
        { class: "links" },
        homes.map((ref) =>
          h(
            "li",
            {},
            h(
              "button",
              {
                type: "button",
                class: "link-button",
                onclick: () => context.select({ node: ref }),
              },
              context.node(ref)?.label ?? ref,
            ),
          ),
        ),
      ),
    ],
    links.length > 0 && [
      h("h3", {}, "Ses liens"),
      h(
        "ul",
        { class: "links" },
        links.map((edge) =>
          h(
            "li",
            {},
            h(
              "button",
              {
                type: "button",
                class: "link-button",
                onclick: () => context.select({ edge: edgeKey(edge) }),
              },
              sentenceOf(edge, context),
            ),
          ),
        ),
      ),
    ],
    wikidata &&
      h("p", { class: "source" }, outLink(wikidata, "Sa fiche Wikidata")),
  ];
}

/**
 * The panel of an edge: the fact, since when, each value with the numbers
 * of its sources, the sources and the dates they were checked, and each
 * site's other facts a click away.
 *
 * @param {import("../../src/server/map.js").EdgeDetail} edge
 * @param {PanelContext} context
 */
export function edgePanel(edge, context) {
  const end = (ref) =>
    h(
      "button",
      {
        type: "button",
        class: "link-button",
        onclick: () => context.select({ node: ref }),
      },
      context.node(ref)?.label ?? ref,
    );
  const sites = context
    .edgesOf(edge.from)
    .find((e) => edgeKey(e) === edgeKey(edge))?.sites;
  return [
    h("span", { class: "category" }, STROKES[strokeOf(edge)].label),
    h(
      "h2",
      {},
      end(edge.from),
      " ",
      h(
        "span",
        { class: "kind" },
        EDGE_KINDS[edge.kind]?.label ?? edge.kind,
        edge.share_pct != null && [
          ` ${frenchShare(edge.share_pct)}`,
          citeView(edge.sources, "share_pct"),
          " de",
        ],
      ),
      " ",
      end(edge.to),
      citeView(edge.sources, "fact"),
    ),
    edge.start_on &&
      h(
        "p",
        {},
        `Depuis ${frenchDate(edge.start_on)}`,
        citeView(edge.sources, "start_on"),
        ".",
      ),
    edge.price &&
      h(
        "p",
        {},
        `Prix payé : ${frenchAmount(
          edge.price.amount,
          CURRENCIES[edge.price.currency]?.symbol ?? edge.price.currency,
        )}`,
        citeView(edge.sources, "price_amount"),
        ".",
      ),
    h("p", {}, sourcesView(edge.sources)),
    (sites ?? []).map((cited) =>
      h(
        "p",
        {},
        h(
          "button",
          {
            type: "button",
            class: "quiet",
            onclick: () => context.light(context.site === cited ? "" : cited),
          },
          context.site === cited
            ? "Éteindre"
            : `Allumer tout ce que ${cited} a établi`,
        ),
      ),
    ),
    h(
      "p",
      { class: "note" },
      "Les participations changent de main : chaque fait porte la date de sa dernière vérification.",
    ),
  ];
}

/**
 * The panel of a link between two fortunes (`fortuneLinksOf`): the two
 * fortunes, and each node their constellations share, a click away. Every
 * fact is in the panels of those nodes and their edges, with its sources.
 *
 * @param {{ from: string, to: string, carriers: string[] }} link
 * @param {PanelContext} context
 */
export function linkPanel(link, context) {
  const button = (ref) =>
    h(
      "button",
      {
        type: "button",
        class: "link-button",
        onclick: () => context.select({ node: ref }),
      },
      context.node(ref)?.label ?? ref,
    );
  const count = link.carriers.length;
  return [
    h("span", { class: "category" }, "Lien entre fortunes"),
    h("h2", {}, button(link.from), " et ", button(link.to)),
    h(
      "p",
      {},
      count > 1
        ? `${count} choses en commun dans la base. Le monde est petit, surtout en haut.`
        : "Une chose en commun dans la base. Le monde est petit, surtout en haut.",
    ),
    h(
      "ul",
      { class: "links" },
      link.carriers.map((ref) => {
        const node = context.node(ref);
        return h(
          "li",
          {},
          button(ref),
          node &&
            h(
              "span",
              { class: "note" },
              ` (${CATEGORIES[node.category]?.label ?? "pas classé"})`,
            ),
        );
      }),
    ),
    h(
      "p",
      { class: "note" },
      "Chaque lien est sourcé dans la fiche de ce qui le porte.",
    ),
  ];
}

/**
 * A node's figures (`NodeDetail.figures`, the latest period of each
 * measure first): each measure's latest value with its period and
 * sources, the earlier periods folded under it. Nothing without figures.
 *
 * @param {import("../../src/server/graph.js").Figure[]} figures
 */
function figuresView(figures) {
  if (figures.length === 0) return false;
  /** @type {Map<string, import("../../src/server/graph.js").Figure[]>} */
  const byMeasure = new Map();
  for (const figure of figures) {
    byMeasure.set(figure.measure, [
      ...(byMeasure.get(figure.measure) ?? []),
      figure,
    ]);
  }
  const line = (figure) => [
    h("strong", {}, frenchFigure(figure)),
    ` ${frenchPeriod(figure.period)}. `,
    sourcesView(figure.sources),
  ];
  return [
    h("h3", {}, "En chiffres"),
    h(
      "dl",
      { class: "figures" },
      [...byMeasure].map(([measure, [latest, ...earlier]]) => [
        h("dt", {}, MEASURES[measure]?.label ?? measure),
        h(
          "dd",
          {},
          line(latest),
          earlier.length > 0 &&
            h(
              "details",
              {},
              h("summary", {}, "Années précédentes"),
              h(
                "ul",
                {},
                earlier.map((figure) => h("li", {}, line(figure))),
              ),
            ),
        ),
      ]),
    ),
    h(
      "p",
      { class: "note" },
      "Tels que publiés, chacun dans sa monnaie : aucun n'est converti.",
    ),
  ];
}

/**
 * An edge in words: « Holdingco possède 48 % de Le Quotidien ».
 *
 * @param {import("/shared/map.js").MapEdge} edge
 * @param {PanelContext} context
 */
export function sentenceOf(edge, context) {
  const name = (ref) => context.node(ref)?.label ?? ref;
  const kind = EDGE_KINDS[edge.kind]?.label ?? edge.kind;
  const share =
    edge.share_pct != null ? ` ${frenchShare(edge.share_pct)} de` : "";
  return `${name(edge.from)} ${kind}${share} ${name(edge.to)}`;
}

/**
 * An estimate's amount as read: in euros, else in dollars (never converted),
 * or null when the ranking gave only a rank.
 *
 * @param {{ amount_eur: number | null, amount_usd: number | null } | null} estimate
 * @returns {string | null}
 */
function amountOf(estimate) {
  if (estimate?.amount_eur > 0) return frenchAmount(estimate.amount_eur);
  if (estimate?.amount_usd > 0) return frenchAmount(estimate.amount_usd, "$");
  return null;
}

/**
 * The field of the amount `amountOf` shows, for its citation.
 *
 * @param {{ amount_eur: number | null }} estimate
 * @returns {string}
 */
function amountField(estimate) {
  return estimate.amount_eur > 0 ? "amount_eur" : "amount_usd";
}

/**
 * A ranking as its estimate names it: « Challenges 2026, 1er ».
 *
 * @param {{ ranking: string, year: number, rank: number | null }} estimate
 */
function rankingOf({ ranking, year, rank }) {
  const name = ranking.charAt(0).toUpperCase() + ranking.slice(1);
  const place = rank == null ? "" : `, ${rank === 1 ? "1er" : `${rank}e`}`;
  return `${name} ${year}${place}`;
}
