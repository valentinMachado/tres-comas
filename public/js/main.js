import { getJson } from "./api.js";
import { showBackstage } from "./backstage.js";
import { h, show } from "./dom.js";
import { savedFilters, showFilters } from "./filters.js";
import { playGame, showEnd } from "./game.js";
import { createSound } from "./sound.js";

/**
 * The page's entry point: the rules screen, a game, its end, « Les
 * coulisses », and back. Each screen replaces the stage's content.
 */

const stage = /** @type {HTMLElement} */ (document.getElementById("stage"));
const soundButton = /** @type {HTMLButtonElement} */ (
  document.getElementById("sound")
);
const sound = createSound();

function paintSound() {
  soundButton.setAttribute("aria-pressed", String(sound.on));
  soundButton.textContent = sound.on ? "Son : oui" : "Son : non";
}
soundButton.addEventListener("click", () => {
  sound.toggle();
  paintSound();
});
paintSound();

/** The rules screen, from the catalog of what the database holds. */
async function rules() {
  show(stage, h("p", { class: "panel loading" }, "On allume les projecteurs…"));
  const { status, body } = await getJson("/api/catalog");
  if (status !== 200) {
    show(
      stage,
      h(
        "div",
        { class: "panel" },
        h(
          "p",
          {},
          status === 503
            ? "Le plateau est vide : la base n'a pas encore été remplie."
            : "Le plateau ne répond pas. Réessayez dans un instant.",
        ),
      ),
    );
    return;
  }
  showFilters(stage, {
    catalog: body,
    filters: savedFilters(),
    onStart: play,
    onBackstage: () => showBackstage(stage, { onBack: rules }),
  });
}

/** @param {import("./filters.js").Filters} filters */
function play(filters) {
  playGame(stage, {
    filters,
    sound,
    onQuit: rules,
    onEnd: function end(played) {
      showEnd(stage, {
        played,
        onReplay: () => play(filters),
        onRules: rules,
        // Back from « Les coulisses », the end of the game again.
        onExplore: (focus) =>
          showBackstage(stage, { focus, onBack: () => end(played) }),
      });
    },
  });
}

rules();
