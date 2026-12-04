import { CATEGORIES, isPossessionCategory } from "/shared/categories.js";
import { CLUES, GUESSES, isClue, isGuess } from "/shared/questions.js";
import { GAME } from "/shared/score.js";
import { getJson, queryOf } from "./api.js";
import { h, show } from "./dom.js";

const STORAGE_KEY = "ruissellement.filters";

/**
 * A game's rules as the player chose them (`Filters` of src/server/quiz.js):
 * an empty list filters nothing.
 *
 * @typedef {{ guess: string, clue: string, categories: string[],
 *   fortunes: string[] }} Filters
 */

/**
 * What the lists of possessions and fortunes are called, by the way the
 * question goes: what is shown one way is what is offered the other.
 */
const LEGENDS = {
  fortune: {
    categories: "Ce qu'on vous montre",
    fortunes: "Les fortunes à deviner",
  },
  possession: {
    categories: "Ce qu'on vous propose",
    fortunes: "Les fortunes qu'on vous montre",
  },
};

/**
 * The rules of the last game, or the defaults; a code no longer known (a
 * category renamed since) is dropped.
 *
 * @returns {Filters}
 */
export function savedFilters() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") ?? {};
  } catch {
    // A broken entry is as good as none.
  }
  const list = (value) =>
    Array.isArray(value) ? value.filter((v) => typeof v === "string") : [];
  return {
    guess: isGuess(saved.guess) ? saved.guess : "fortune",
    clue: isClue(saved.clue) ? saved.clue : "all",
    categories: list(saved.categories).filter(isPossessionCategory),
    fortunes: list(saved.fortunes),
  };
}

/**
 * The screen where a game's rules are chosen: which way the question goes,
 * the clue, the categories and the fortunes, with how many questions they
 * allow (`/api/pool-size`).
 *
 * @param {HTMLElement} stage
 * @param {object} options
 * @param {{ categories: Record<string, number>, fortunes: Array<{ ref: string,
 *   label: string, foreign: boolean, categories: Record<string, number> }> }}
 *   options.catalog From `/api/catalog`.
 * @param {Filters} options.filters The rules to start from.
 * @param {(filters: Filters) => void} options.onStart
 * @param {() => void} options.onBackstage Opens « Les coulisses ».
 */
export function showFilters(stage, { catalog, filters, onStart, onBackstage }) {
  /** @type {AbortController | null} */
  let pending = null;
  const pool = h("p", { class: "pool", "aria-live": "polite" });
  const start = h(
    "button",
    { type: "submit", class: "cta" },
    "Lancer la partie",
  );

  const radios = (name, table, current) =>
    Object.entries(table).map(([code, { label }]) =>
      h(
        "label",
        { class: "chip" },
        h("input", {
          type: "radio",
          name,
          value: code,
          checked: code === current,
        }),
        h("span", {}, label),
      ),
    );

  const categoryChips = Object.keys(CATEGORIES)
    .filter((code) => isPossessionCategory(code))
    .filter((code) => catalog.categories[code] > 0)
    .map((code) =>
      h(
        "label",
        { class: "chip", title: CATEGORIES[code].hint },
        h("input", {
          type: "checkbox",
          name: "categories",
          value: code,
          checked: filters.categories.includes(code),
        }),
        h("span", {}, CATEGORIES[code].label),
        h("small", {}, catalog.categories[code]),
      ),
    );

  const fortuneChips = catalog.fortunes.map((fortune) => {
    const count = Object.values(fortune.categories).reduce((a, b) => a + b, 0);
    return h(
      "label",
      { class: "chip" },
      h("input", {
        type: "checkbox",
        name: "fortunes",
        value: fortune.ref,
        checked: filters.fortunes.includes(fortune.ref),
        disabled: count === 0,
      }),
      h("span", {}, fortune.label),
      fortune.foreign && h("em", { class: "badge" }, "étranger"),
      h("small", {}, count),
    );
  });

  const categoriesLegend = h("legend", {});
  const fortunesLegend = h("legend", {});
  const form = h(
    "form",
    { class: "rules panel" },
    h(
      "div",
      { class: "rules-head" },
      h("h2", {}, "Les règles du jeu"),
      h(
        "button",
        { type: "button", class: "quiet", onclick: onBackstage },
        "Les coulisses : qui détient quoi",
      ),
    ),
    h(
      "fieldset",
      {},
      h("legend", {}, "Ce qu'on devine"),
      h("div", { class: "chips" }, radios("guess", GUESSES, filters.guess)),
    ),
    h(
      "fieldset",
      {},
      h("legend", {}, "L'indice"),
      h("div", { class: "chips" }, radios("clue", CLUES, filters.clue)),
    ),
    h(
      "fieldset",
      {},
      categoriesLegend,
      h("p", { class: "note" }, "Rien de coché : tout."),
      h("div", { class: "chips" }, categoryChips),
    ),
    h(
      "fieldset",
      {},
      fortunesLegend,
      h("p", { class: "note" }, "Rien de coché : toutes."),
      h("div", { class: "chips chips-long" }, fortuneChips),
    ),
    h("div", { class: "launch" }, pool, start),
  );

  /** The rules as the form has them now. */
  function current() {
    const data = new FormData(form);
    return {
      guess: String(data.get("guess")),
      clue: String(data.get("clue")),
      categories: data.getAll("categories").map(String),
      fortunes: data.getAll("fortunes").map(String),
    };
  }

  async function refresh() {
    const rules = current();
    categoriesLegend.textContent = LEGENDS[rules.guess].categories;
    fortunesLegend.textContent = LEGENDS[rules.guess].fortunes;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rules));
    pending?.abort();
    pending = new AbortController();
    pool.textContent = "On compte…";
    let answer;
    try {
      answer = await getJson(
        `/api/pool-size?${queryOf(rules)}`,
        pending.signal,
      );
    } catch {
      return; // Aborted: a newer count is on its way.
    }
    const available = answer.status === 200 ? answer.body.available : null;
    start.disabled = !available;
    if (available == null) pool.textContent = "Le compteur est en panne.";
    else if (available === 0)
      pool.textContent = "Aucune question avec ces règles.";
    else if (available < GAME.questions) {
      pool.textContent = `${available} question${available > 1 ? "s" : ""} disponible${available > 1 ? "s" : ""} : la partie sera courte.`;
    } else pool.textContent = `${available} questions disponibles`;
  }

  form.addEventListener("change", refresh);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    pending?.abort();
    onStart(current());
  });
  show(stage, form);
  refresh();
}
