import { sourceSite } from "/shared/format.js";
import { IMAGE_KINDS } from "/shared/image-kinds.js";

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
  for (const child of children.flat()) {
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

/** A source as a link named by its site. */
export function sourceLink(url) {
  return outLink(url, sourceSite(url) ?? url);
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
 * Replaces what a container shows.
 *
 * @param {HTMLElement} container
 * @param {...Node} nodes
 */
export function show(container, ...nodes) {
  container.replaceChildren(...nodes);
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
