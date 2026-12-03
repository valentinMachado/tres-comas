import { CATEGORIES } from "/shared/categories.js";
import { EDGE_KINDS } from "/shared/edge-kinds.js";
import { frenchDate, frenchShare } from "/shared/format.js";
import { factsOf, hostLines, verdictOf } from "/shared/host.js";
import { IMAGE_KINDS } from "/shared/image-kinds.js";
import { GUESSES } from "/shared/questions.js";
import { GAME, tally } from "/shared/score.js";
import { getJson, queryOf } from "./api.js";
import {
  citeView,
  creditView,
  durationOf,
  h,
  show,
  sourcesView,
  wait,
} from "./dom.js";

/** The letters of the four tiles. */
const LETTERS = ["A", "B", "C", "D"];

/** The keys that pick a tile, by its index. */
const KEYS = [
  ["a", "1"],
  ["b", "2"],
  ["c", "3"],
  ["d", "4"],
];

/**
 * The `shown.ref` of the questions of earlier games, sent as `exclude` so a
 * new game asks something else (docs/API.md); the most recent kept.
 */
const SEEN_KEY = "ruissellement.seen";
const SEEN_MAX = 150;

/** From the last seconds on, the clock ticks aloud and turns red. */
const HURRY_SECONDS = 5;

/**
 * What differs with the way a question goes (`GUESSES`): what is shown, what
 * a tile holds, how the answer is asked, and which tile it makes right.
 *
 * @type {Record<string, { shown: (q: any) => Node, tile: (c: any) => Node,
 *   credits: (q: any) => any[], answerQuery: (q: any) => string,
 *   rightRef: (answer: any) => string }>}
 */
const BY_GUESS = {
  fortune: {
    shown: (q) => cardView(q.shown, { large: true }),
    tile: (choice) => fortuneView(choice),
    credits: (q) => (q.shown.image ? [[null, q.shown.image]] : []),
    answerQuery: (q) =>
      new URLSearchParams({ possession: q.shown.ref }).toString(),
    rightRef: (answer) => answer.fortune.ref,
  },
  possession: {
    shown: (q) => fortuneView(q.shown, { large: true }),
    tile: (choice) => cardView(choice),
    credits: (q) =>
      q.choices
        .map((choice, i) => [LETTERS[i], choice.image])
        .filter(([, image]) => image),
    answerQuery: (q) =>
      new URLSearchParams({
        fortune: q.shown.ref,
        among: q.choices.map((c) => c.ref).join(","),
      }).toString(),
    rightRef: (answer) => answer.possession.ref,
  },
};

/**
 * One answer of a game: `Result` of src/shared/score.js, with how it went and
 * the answer the server gave (null when it could not be had).
 *
 * @typedef {{ right: boolean, secondsLeft: number, outcome: string,
 *   answer: any }} Played
 */

/**
 * Plays a game: draws its questions under the filters, asks them one by one
 * against the clock, reveals each answer with its sources, and hands the
 * answers on at the end.
 *
 * @param {HTMLElement} stage
 * @param {object} options
 * @param {import("./filters.js").Filters} options.filters
 * @param {ReturnType<import("./sound.js").createSound>} options.sound
 * @param {(played: Played[]) => void} options.onEnd
 * @param {() => void} options.onQuit
 */
export async function playGame(stage, { filters, sound, onEnd, onQuit }) {
  show(stage, h("p", { class: "panel loading" }, "On prépare le plateau…"));
  const { status, body } = await getJson(
    `/api/questions?${queryOf(filters, { count: GAME.questions, exclude: readSeen() })}`,
  );
  if (status !== 200) {
    show(
      stage,
      h(
        "div",
        { class: "panel" },
        h(
          "p",
          {},
          status === 404
            ? "Aucune question avec ces règles."
            : "Le plateau ne répond pas. Réessayez dans un instant.",
        ),
        h(
          "button",
          { type: "button", class: "cta", onclick: onQuit },
          "Changer les règles",
        ),
      ),
    );
    return;
  }
  remember(body.questions.map((q) => q.shown.ref));

  /** @type {Played[]} */
  const played = [];
  let stopped = false;
  /** Undoes what the question on screen has started (clock, keys). */
  let cleanup = () => {};

  const counter = h("span", { class: "counter" });
  const score = h("output", { class: "score" }, "0");
  const streak = h("span", { class: "streak" });
  const quit = h(
    "button",
    {
      type: "button",
      class: "quiet",
      onclick: () => {
        stopped = true;
        cleanup();
        onQuit();
      },
    },
    "Quitter",
  );
  const scoreboard = h(
    "header",
    { class: "scoreboard" },
    counter,
    streak,
    score,
    quit,
  );
  const slot = h("div", { class: "slot" });
  show(stage, h("div", { class: "board" }, scoreboard, slot));

  for (const [index, question] of body.questions.entries()) {
    counter.textContent = `Question ${index + 1} / ${body.questions.length}`;
    const result = await ask(question);
    if (stopped) return;
    played.push(result);
    const tallied = tally(played);
    score.textContent = String(tallied.score);
    score.classList.remove("bump");
    void score.offsetWidth; // Restarts the animation.
    score.classList.add("bump");
    streak.textContent = tallied.streak >= 2 ? `Série ×${tallied.streak}` : "";
    await reveal(
      question,
      result,
      tallied,
      index === body.questions.length - 1,
    );
    if (stopped) return;
  }
  onEnd(played);

  /**
   * Asks a question until a tile is picked or the time runs out, then asks
   * the server for the answer.
   *
   * @param {any} question
   * @returns {Promise<Played>}
   */
  function ask(question) {
    const view = BY_GUESS[question.guess];
    const limit = GAME.seconds * 1000;
    const seconds = h("span", { class: "seconds" }, GAME.seconds);
    const clock = h(
      "div",
      { class: "clock", role: "timer", "aria-label": "Temps restant" },
      h("div", { class: "clock-bar" }),
      seconds,
    );
    const tiles = question.choices.map((choice, i) =>
      h(
        "button",
        { type: "button", class: "tile", "data-letter": LETTERS[i] },
        h("span", { class: "letter", "aria-hidden": "true" }, LETTERS[i]),
        h("span", { class: "tile-body" }, view.tile(choice)),
      ),
    );
    const credits = view.credits(question);
    show(
      slot,
      clock,
      h(
        "section",
        { class: "question panel" },
        h("h2", { class: "prompt" }, GUESSES[question.guess].label),
        view.shown(question),
      ),
      h("div", { class: "tiles" }, tiles),
      credits.length > 0 &&
        h(
          "p",
          { class: "credits" },
          credits.map(([letter, image]) =>
            h("span", {}, letter && `${letter} — `, creditView(image)),
          ),
        ),
    );

    return new Promise((resolve) => {
      const started = performance.now();
      let frame = 0;
      let lastWhole = GAME.seconds;
      let settled = false;

      const onKey = (event) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const index = KEYS.findIndex((keys) =>
          keys.includes(event.key.toLowerCase()),
        );
        if (index !== -1 && index < tiles.length) settle(index);
      };
      tiles.forEach((tile, i) =>
        tile.addEventListener("click", () => settle(i)),
      );
      document.addEventListener("keydown", onKey);
      cleanup = () => {
        cancelAnimationFrame(frame);
        document.removeEventListener("keydown", onKey);
      };

      const tick = (now) => {
        const left = Math.max(limit - (now - started), 0);
        const whole = Math.ceil(left / 1000);
        clock.style.setProperty("--left", String(left / limit));
        seconds.textContent = String(whole);
        clock.classList.toggle("hurry", whole <= HURRY_SECONDS);
        if (whole < lastWhole && whole > 0 && whole <= HURRY_SECONDS) {
          sound.play("tick");
        }
        lastWhole = whole;
        if (left <= 0) settle(null);
        else frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);

      /** @param {number | null} pick The tile picked, null when time ran out. */
      async function settle(pick) {
        if (settled) return;
        settled = true;
        cleanup();
        const secondsLeft =
          pick === null
            ? 0
            : Math.max(limit - (performance.now() - started), 0) / 1000;
        for (const tile of tiles) tile.disabled = true;
        if (pick !== null) {
          tiles[pick].classList.add("picked");
          sound.play("pick");
        } else clock.classList.add("over");

        const [{ status: answered, body: answer }] = await Promise.all([
          getJson(`/api/answer?${view.answerQuery(question)}`),
          // A beat of suspense before the verdict (docs/DESIGN.md).
          wait(pick === null ? 0 : durationOf("--suspense")),
        ]);
        if (answered !== 200) {
          resolve({
            right: false,
            secondsLeft,
            outcome: "unknown",
            answer: null,
          });
          return;
        }
        const rightRef = view.rightRef(answer);
        const right = pick !== null && question.choices[pick].ref === rightRef;
        question.choices.forEach((choice, i) => {
          if (choice.ref === rightRef) tiles[i].classList.add("right");
          else if (i === pick) tiles[i].classList.add("wrong");
        });
        const outcome = pick === null ? "timeout" : right ? "right" : "wrong";
        sound.play(outcome);
        resolve({ right, secondsLeft, outcome, answer });
      }
    });
  }

  /**
   * Shows the host's line and the answer with its sources, until the player
   * moves on.
   *
   * @param {any} question
   * @param {Played} result
   * @param {ReturnType<typeof tally>} tallied
   * @param {boolean} last
   * @returns {Promise<void>}
   */
  function reveal(question, result, tallied, last) {
    const earned = tallied.points.at(-1);
    const lines = result.answer
      ? hostLines({
          outcome: result.outcome,
          category: result.answer.possession.category,
          facts: factsOf(result.answer),
          streak: tallied.streak,
        })
      : [
          "Petit incident en régie : la réponse n'arrive pas. On passe à la suite.",
        ];
    const next = h(
      "button",
      { type: "button", class: "cta" },
      last ? "Voir le score" : "Question suivante",
    );
    slot.append(
      h(
        "section",
        {
          class: `reveal panel outcome-${result.outcome}`,
          "aria-live": "polite",
        },
        h(
          "div",
          { class: "host" },
          h("span", { class: "host-mic", "aria-hidden": "true" }),
          h(
            "div",
            {},
            lines.map((line) => h("p", {}, line)),
          ),
          earned > 0 && h("span", { class: "earned" }, `+${earned}`),
        ),
        result.answer && answerView(result.answer),
        next,
      ),
    );
    next.focus({ preventScroll: true });
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    next.scrollIntoView({
      behavior: still ? "auto" : "smooth",
      block: "nearest",
    });
    return new Promise((resolve) =>
      next.addEventListener("click", () => resolve(), { once: true }),
    );
  }
}

/**
 * The end of a game: the score, the host's verdict, and each answer again.
 *
 * @param {HTMLElement} stage
 * @param {object} options
 * @param {Played[]} options.played
 * @param {() => void} options.onReplay
 * @param {() => void} options.onRules
 * @param {(focus: { fortune: string, possession: string }) => void}
 *   options.onExplore Opens « Les coulisses » on an answer's fortune.
 */
export function showEnd(stage, { played, onReplay, onRules, onExplore }) {
  const { score, right, best, points } = tally(played);
  show(
    stage,
    h(
      "section",
      { class: "end panel" },
      h("h2", {}, "Fin de la partie"),
      h("p", { class: "final-score" }, h("output", {}, score), " points"),
      h(
        "p",
        { class: "final-stats" },
        `${right} bonne${right > 1 ? "s" : ""} réponse${right > 1 ? "s" : ""} sur ${played.length}`,
        best >= 2 && ` · meilleure série : ${best}`,
      ),
      h(
        "div",
        { class: "host" },
        h("span", { class: "host-mic", "aria-hidden": "true" }),
        h("p", {}, verdictOf(right, played.length)),
      ),
      h(
        "ol",
        { class: "recap" },
        played.map((p, i) =>
          h(
            "li",
            { class: p.right ? "is-right" : "is-wrong" },
            h(
              "span",
              { class: "mark", "aria-label": p.right ? "juste" : "faux" },
              p.right ? "✓" : "✗",
            ),
            p.answer
              ? [p.answer.possession.label, " → ", p.answer.fortune.label]
              : "réponse indisponible",
            points[i] > 0 && h("small", {}, ` +${points[i]}`),
            p.answer &&
              h(
                "button",
                {
                  type: "button",
                  class: "explore-link",
                  onclick: () =>
                    onExplore({
                      fortune: p.answer.fortune.ref,
                      possession: p.answer.possession.ref,
                    }),
                },
                "voir dans les coulisses",
              ),
          ),
        ),
      ),
      h(
        "div",
        { class: "launch" },
        h(
          "button",
          { type: "button", class: "cta", onclick: onReplay },
          "Rejouer",
        ),
        h(
          "button",
          { type: "button", class: "quiet", onclick: onRules },
          "Changer les règles",
        ),
      ),
    ),
  );
}

/**
 * A possession as a question or an answer shows it (`Card` of docs/API.md):
 * its image, category, name and description, each only when sent.
 *
 * @param {any} card
 * @param {{ large?: boolean, credit?: boolean }} [options] `credit` puts the
 *   image's attribution under it.
 */
function cardView(card, { large = false, credit = false } = {}) {
  const category = CATEGORIES[card.category];
  const image = card.image;
  // The alt text must not say what the clue hides.
  const alt = card.label
    ? `${IMAGE_KINDS[image?.kind]?.label ?? "image"} : ${card.label}`
    : `${IMAGE_KINDS[image?.kind]?.label ?? "image"} à deviner`;
  return h(
    "div",
    { class: large ? "card card-large" : "card" },
    image &&
      h(
        "figure",
        {},
        h("img", {
          src: image.url,
          alt,
          loading: "lazy",
          onerror: (event) => event.currentTarget.closest("figure")?.remove(),
        }),
        credit && h("figcaption", {}, creditView(image)),
      ),
    category && h("span", { class: "category" }, category.label),
    card.label && h("strong", { class: "card-label" }, card.label),
    card.description && h("q", { class: "card-description" }, card.description),
    !card.label && !card.description && !image && h("span", {}, "?"),
  );
}

/**
 * A fortune as a question shows or offers it.
 *
 * @param {{ label: string, foreign: boolean }} fortune
 * @param {{ large?: boolean }} [options]
 */
function fortuneView(fortune, { large = false } = {}) {
  return h(
    "span",
    { class: large ? "fortune fortune-large" : "fortune" },
    fortune.label,
    fortune.foreign && h("em", { class: "badge" }, "étranger"),
  );
}

/**
 * The answer, every fact with its source and the date it was checked:
 * the possession in full, its fortune, and the chain from the fortune down.
 *
 * @param {any} answer From `/api/answer`.
 */
function answerView(answer) {
  return h(
    "div",
    { class: "answer" },
    h(
      "div",
      { class: "answer-head" },
      cardView(answer.possession, { credit: true }),
      h(
        "p",
        { class: "answer-owner" },
        "À ",
        h("strong", {}, answer.fortune.label),
        answer.fortune.foreign && h("em", { class: "badge" }, "étranger"),
      ),
    ),
    h("h3", {}, "La chaîne de détention"),
    h("ol", { class: "chain" }, [...answer.chain].reverse().map(linkView)),
    h(
      "p",
      {},
      sourcesView(
        answer.fortune.sources,
        "Fortune : source",
        "Fortune : sources",
      ),
    ),
    h(
      "p",
      { class: "note" },
      "Les participations changent de main : chaque fait porte la date de sa dernière vérification.",
    ),
  );
}

/**
 * A link of the chain: who holds whom, how much, since when, each value
 * followed by the numbers of its sources, then the sources.
 *
 * @param {any} link
 */
function linkView(link) {
  return h(
    "li",
    {},
    h(
      "span",
      { class: "fact" },
      h("strong", {}, link.from.label),
      " ",
      h(
        "span",
        { class: "kind" },
        EDGE_KINDS[link.kind]?.label ?? link.kind,
        link.share_pct != null && [
          ` ${frenchShare(link.share_pct)}`,
          citeView(link.sources, "share_pct"),
          " de",
        ],
      ),
      " ",
      h("strong", {}, link.to.label),
      citeView(link.sources, "fact"),
      link.start_on && [
        `, depuis ${frenchDate(link.start_on)}`,
        citeView(link.sources, "start_on"),
      ],
    ),
    sourcesView(link.sources),
  );
}

/** @returns {string[]} */
function readSeen() {
  try {
    const seen = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]");
    return Array.isArray(seen)
      ? seen.filter((ref) => typeof ref === "string")
      : [];
  } catch {
    return [];
  }
}

/** @param {string[]} refs */
function remember(refs) {
  const seen = [...readSeen().filter((ref) => !refs.includes(ref)), ...refs];
  localStorage.setItem(SEEN_KEY, JSON.stringify(seen.slice(-SEEN_MAX)));
}
