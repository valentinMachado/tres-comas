import { showMap } from "./map.js";

/**
 * The page's entry point: the map, full screen (docs/DESIGN.md). The quiz
 * (`filters.js`, `game.js`) is set aside while the map is built: its code
 * stays, no link leads to it.
 */

showMap({
  frame: /** @type {HTMLElement} */ (document.getElementById("map")),
  panel: /** @type {HTMLElement} */ (document.getElementById("panel")),
  legend: /** @type {HTMLElement} */ (document.getElementById("legend-body")),
  search: /** @type {HTMLInputElement} */ (document.getElementById("search")),
  results: /** @type {HTMLElement} */ (document.getElementById("results")),
  filters: /** @type {HTMLDetailsElement} */ (
    document.getElementById("filters")
  ),
});
