import { sourceSite } from "/shared/format.js";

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
  const element = document.createElement(tag);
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
