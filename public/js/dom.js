import { frenchDate, sourceSite } from "/shared/format.js";
import { IMAGE_KINDS } from "/shared/image-kinds.js";
import { citationsOf } from "/shared/sources.js";

/** The namespace of SVG elements. */
const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * Builds an element. Every text goes in as a text node, never as HTML: the
 * labels and descriptions come from Wikidata and Commons.
 *
 * @param {string} tag
 * @param {Record<string, unknown>} [attributes] `class`, `on<event>`
 *   handlers, booleans (set when true), anything else as an attribute.
 * @param {...(Node | string | number | null | undefined | false)} children
 * @returns {HTMLElement}
 */
export function h(tag, attributes = {}, ...children) {
  return fill(document.createElement(tag), attributes, children);
}

/**
 * Builds an SVG element, as `h` builds an HTML one.
 *
 * @param {string} tag
 * @param {Record<string, unknown>} [attributes]
 * @param {...(Node | string | number | null | undefined | false)} children
 * @returns {SVGElement}
 */
export function svg(tag, attributes = {}, ...children) {
  return fill(document.createElementNS(SVG_NS, tag), attributes, children);
}

/**
 * Sets an element's attributes and appends its children, text as text.
 *
 * @template {Element} E
 * @param {E} element
 * @param {Record<string, unknown>} attributes
 * @param {Array<Node | string | number | null | undefined | false>} children
 * @returns {E}
 */
function fill(element, attributes, children) {
  for (const [name, value] of Object.entries(attributes)) {
    if (value == null || value === false) continue;
    if (name.startsWith("on") && typeof value === "function") {
      element.addEventListener(name.slice(2), /** @type {any} */ (value));
    } else {
      element.setAttribute(name, value === true ? "" : String(value));
    }
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    element.append(child instanceof Node ? child : String(child));
  }
  return element;
}

/**
 * A link out of the site, opened in a new tab, or the text alone when the
 * URL is not http or https.
 *
 * @param {string} url
 * @param {string} text
 * @returns {HTMLElement | string}
 */
export function outLink(url, text) {
  if (!sourceSite(url)) return text;
  return h(
    "a",
    { href: url, target: "_blank", rel: "noopener noreferrer" },
    text,
  );
}

/**
 * The sources of a fact, numbered as the values cite them: each named by
 * its title or its site, with when it was published and when it was checked.
 * A lone source goes unnumbered, since it backs every value.
 *
 * @param {ReadonlyArray<import("/shared/sources.js").Source>} sources
 * @param {string} [one] What comes before a lone source.
 * @param {string} [many] What comes before several.
 * @returns {HTMLElement}
 */
export function sourcesView(sources, one = "Source", many = `${one}s`) {
  const numbered = sources.length > 1;
  return h(
    "span",
    { class: "source" },
    `${numbered ? many : one} : `,
    sources.map((source, index) => [
      index > 0 && " ; ",
      numbered && `[${index + 1}] `,
      outLink(source.url, source.title ?? sourceSite(source.url) ?? source.url),
      source.published_on && `, ${frenchDate(source.published_on)}`,
      `, vérifiée le ${frenchDate(source.checked_on)}`,
    ]),
  );
}

/**
 * The numbers of the sources establishing a value, after it, as
 * Wikipedia's « [1][2] »; nothing when the fact has a lone source.
 *
 * @param {ReadonlyArray<import("/shared/sources.js").Source>} sources
 * @param {string} field `fact` or the value's field.
 * @returns {HTMLElement | false}
 */
export function citeView(sources, field) {
  if (sources.length < 2) return false;
  const numbers = citationsOf(sources, field);
  return (
    numbers.length > 0 &&
    h("sup", { class: "cite" }, numbers.map((n) => `[${n}]`).join(""))
  );
}

/**
 * What a Commons image's licence asks to show with it: author, licence, and
 * the file's page, which carries the licence's text.
 *
 * @param {{ kind: string, license: string, author: string | null,
 *   commons_url: string }} image
 */
export function creditView(image) {
  return h(
    "small",
    { class: "credit" },
    `${IMAGE_KINDS[image.kind]?.label ?? "Image"} : `,
    [image.author, image.license].filter(Boolean).join(", "),
    " — ",
    outLink(image.commons_url, "Wikimedia Commons"),
  );
}

/**
 * Replaces what a container shows. Arrays are flattened and empty values
 * skipped, as `h` does with children: `replaceChildren` would write an
 * array as text.
 *
 * @param {Element} container
 * @param {...(Node | string | null | undefined | false | Array<unknown>)} nodes
 */
export function show(container, ...nodes) {
  container.replaceChildren(
    ...nodes.flat(Infinity).filter((node) => node != null && node !== false),
  );
}

/**
 * A promise resolved after a while.
 *
 * @param {number} ms
 * @returns {Promise<void>}
 */
export function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * A duration of the design's custom properties (`--suspense: 900ms`), in
 * milliseconds, so the script waits as long as the CSS animates.
 *
 * @param {string} name
 * @returns {number}
 */
export function durationOf(name) {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  const ms = Number.parseFloat(value);
  return value.endsWith("ms") ? ms : ms * 1000 || 0;
}
