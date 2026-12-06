import { CATEGORIES } from "/shared/categories.js";
import { searchNodes } from "/shared/find.js";
import { h, show } from "./dom.js";

/**
 * The search over the map already loaded (docs/DESIGN.md § Finding and
 * sharing): as the visitor types, the nodes whose name matches, ignoring
 * accents and case (`searchNodes`), each with its category and its
 * fortunes. A choice, by a click or Enter, hands the node to the map.
 */

/** How many fortunes a result names before « + n ». */
const FORTUNES_SHOWN = 2;

/**
 * Wires the search box.
 *
 * @param {object} options
 * @param {HTMLInputElement} options.input A combobox (`role`, `aria-*`).
 * @param {HTMLElement} options.results Its listbox.
 * @param {Map<string, import("/shared/map.js").MapNode>} options.nodes
 * @param {(ref: string) => void} options.choose
 */
export function searchBox({ input, results, nodes, choose }) {
  /** @type {import("/shared/map.js").MapNode[]} */
  let found = [];
  let active = -1;

  input.addEventListener("input", () => {
    found = searchNodes(nodes.values(), input.value);
    active = found.length > 0 ? 0 : -1;
    paint();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (found.length === 0) return;
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      active = (active + step + found.length) % found.length;
      paint();
    } else if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      pick(found[active]);
    } else if (event.key === "Escape") {
      // Escape empties the box, and leaves the panel to the map's Escape.
      if (input.value !== "") event.stopPropagation();
      clear();
    }
  });
  input.addEventListener("blur", () => close());
  input.addEventListener("focus", () => paint());
  input.closest("[hidden]")?.removeAttribute("hidden");

  /** Shows the results, the active one marked, or says none matched. */
  function paint() {
    const open = input.value.trim() !== "" && document.activeElement === input;
    results.hidden = !open;
    input.setAttribute("aria-expanded", String(open));
    input.removeAttribute("aria-activedescendant");
    if (!open) return;
    if (found.length === 0) {
      show(
        results,
        h("li", { class: "empty" }, "Rien de ce nom sur la carte. Pas encore."),
      );
      return;
    }
    show(
      results,
      found.map((node, i) =>
        h(
          "li",
          {
            id: `result-${i}`,
            role: "option",
            "aria-selected": String(i === active),
            // Before the blur, so the list is still there to be clicked.
            onmousedown: (event) => event.preventDefault(),
            onclick: () => pick(node),
          },
          h("span", { class: "result-name" }, node.label),
          h("span", { class: "result-meta" }, metaOf(node)),
        ),
      ),
    );
    if (active >= 0) {
      input.setAttribute("aria-activedescendant", `result-${active}`);
      results.children[active]?.scrollIntoView({ block: "nearest" });
    }
  }

  /**
   * What a result says under its name: its category and the fortunes
   * whose map holds it.
   *
   * @param {import("/shared/map.js").MapNode} node
   */
  function metaOf(node) {
    if (node.fortune) return "Fortune";
    const category = CATEGORIES[node.category]?.label ?? "Pas classé";
    const homes = node.fortunes.map((ref) => nodes.get(ref)?.label ?? ref);
    const named = homes.slice(0, FORTUNES_SHOWN).join(", ");
    const more = homes.length - FORTUNES_SHOWN;
    return homes.length === 0
      ? category
      : `${category} · ${named}${more > 0 ? ` + ${more}` : ""}`;
  }

  /** Hands a node to the map, and empties the box. */
  function pick(node) {
    clear();
    input.blur();
    choose(node.ref);
  }

  function clear() {
    input.value = "";
    found = [];
    active = -1;
    paint();
  }

  function close() {
    results.hidden = true;
    input.setAttribute("aria-expanded", "false");
  }
}
