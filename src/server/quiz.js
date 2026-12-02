import { SERVABLE_IMAGE_SQL, SHOWABLE_EDGE_SQL } from "../db/showable.js";
import { IMAGE_KINDS } from "../shared/image-kinds.js";
import { fortunesOf } from "../shared/ownership.js";
import { CLUES } from "../shared/questions.js";
import { redact } from "../shared/text.js";

/** How many answers a question offers: the right one and the decoys. */
export const CHOICES = 4;

/**
 * What a player chose before a game. Within a list, any value matches (OR);
 * between the lists, all must (AND). An empty or missing list filters
 * nothing.
 *
 * @typedef {object} Filters
 * @property {string} [guess] A code of `GUESSES`; `fortune` by default.
 * @property {string} [clue] A code of `CLUES`; `all` by default.
 * @property {string[]} [categories] Codes of `CATEGORIES`: the possessions
 *   shown, or offered when the fortune is shown.
 * @property {string[]} [fortunes] References of the fortunes guessed (the
 *   right answers), or shown when the possession is guessed.
 */

/**
 * A question as the page receives it: what is shown, and the answers to
 * choose from in the order shown. The right one is not marked: the page asks
 * `answer()` once the player has chosen.
 *
 * - `guess: "fortune"`: `shown` is a `Card`, `choices` are `FortuneChoice`s.
 * - `guess: "possession"`: `shown` is a `FortuneChoice`, `choices` are
 *   `Card`s.
 *
 * @typedef {object} Question
 * @property {string} guess
 * @property {string} clue
 * @property {Card | FortuneChoice} shown
 * @property {Array<Card | FortuneChoice>} choices
 */

/**
 * @typedef {object} FortuneChoice
 * @property {string} ref
 * @property {string} label The answer as the ranking words it.
 * @property {boolean} foreign
 */

/**
 * A possession as a question shows it: only the fields its clue shows, the
 * others null. A description has the names of its owners masked, and its
 * own name when the clue hides it.
 *
 * @typedef {object} Card
 * @property {string} ref Its QID, or its slug for an entity Wikidata lacks.
 * @property {string} category A code of `CATEGORIES`.
 * @property {string | null} label
 * @property {string | null} description
 * @property {Image | null} image
 */

/**
 * A thumbnail with what its licence asks to show along with it.
 *
 * @typedef {object} Image
 * @property {string} url Where the server serves it.
 * @property {string} kind A code of `IMAGE_KINDS`.
 * @property {string} license
 * @property {string | null} author
 * @property {string} commons_url Its page on Commons, which carries the licence.
 */

/**
 * The answer about a possession: the possession in full, its fortune, and the
 * chain of edges leading from one to the other, each with its source and the
 * date it was checked.
 *
 * @typedef {object} Answer
 * @property {Card} possession
 * @property {FortuneChoice & { source_url: string, checked_on: string }} fortune
 * @property {Link[]} chain From the possession upward.
 */

/**
 * @typedef {object} Link
 * @property {{ ref: string, label: string }} from
 * @property {{ ref: string, label: string }} to
 * @property {string} kind A code of `EDGE_KINDS`.
 * @property {number | null} share_pct
 * @property {boolean} controls
 * @property {string | null} start_on
 * @property {string} source_url
 * @property {string} checked_on
 */

/**
 * The quiz over a database, as `management/design-donnees.md` § « Tirer une
 * question » says. It reads the database on every call, so a crawl landing
 * while the server runs is seen at the next one. Only what may be shown
 * leaves it: showable edges (`SHOWABLE_EDGE_SQL`) and servable images
 * (`SERVABLE_IMAGE_SQL`).
 *
 * A possession can be asked about when it has a category, is not itself a
 * fortune, and leads up to exactly one fortune through showable, current
 * edges (`fortunesOf`); two fortunes make it ambiguous, and it is left out.
 * A wrong answer is never linked to the right one in any way, by an edge
 * confirmed or still a candidate: a minority owner offered as a wrong answer
 * would be a right one.
 *
 * A possession whose name gives its owner away (what `redact` would mask in
 * it: « Groupe Arnault ») never shows that name in a question, whichever way
 * it goes: its card shows the clue's other fields, and a clue left with
 * nothing to show does not ask it.
 *
 * @param {import("node:sqlite").DatabaseSync} db Opened read-only.
 * @param {{ random?: () => number }} [options] `random` as `Math.random`,
 *   the tests give their own.
 */
export function createQuiz(db, { random = Math.random } = {}) {
  const entitiesQuery = db.prepare(
    "SELECT id, coalesce(qid, slug) AS ref, category, label, description FROM entity",
  );
  const fortunesQuery = db.prepare(
    "SELECT entity_id, label, is_foreign, source_url, checked_on FROM fortune ORDER BY label",
  );
  // A rejected edge links nothing; an ended one no longer holds.
  const edgesQuery = db.prepare(
    `SELECT from_id AS "from", to_id AS "to", kind, controls, share_pct,
            start_on, source_url, checked_on, (${SHOWABLE_EDGE_SQL}) AS showable
     FROM edge WHERE status <> 'rejected' AND end_on IS NULL ORDER BY id`,
  );
  const imagesQuery = db.prepare(
    `SELECT entity_id, kind, file, commons_url, license, author FROM image
     WHERE ${SERVABLE_IMAGE_SQL}`,
  );

  /**
   * The database as it is now, and what follows from it: each possession
   * that can be asked about, with its fortune and the chain to it.
   */
  function snapshot() {
    const entities = new Map(entitiesQuery.all().map((e) => [e.id, e]));
    const fortunes = new Map(fortunesQuery.all().map((f) => [f.entity_id, f]));
    const edges = edgesQuery.all();
    const showable = edges.filter((edge) => edge.showable);
    const isFortune = (id) => fortunes.has(id);

    /** @type {Map<number, Map<string, any>>} */
    const images = new Map();
    for (const image of imagesQuery.all()) {
      if (!images.has(image.entity_id)) images.set(image.entity_id, new Map());
      images.get(image.entity_id).set(image.kind, image);
    }

    /** @type {Map<number, { fortune: number, chain: any[] }>} */
    const askable = new Map();
    for (const entity of entities.values()) {
      if (entity.category == null || isFortune(entity.id)) continue;
      const reached = fortunesOf(entity.id, showable, isFortune);
      if (reached.size !== 1) continue;
      const [[fortune, chain]] = reached;
      askable.set(entity.id, { fortune, chain });
    }

    /** @type {Map<number, Set<number>>} */
    const linkedCache = new Map();
    /** The fortunes linked to a possession in any way. */
    function linked(id) {
      if (!linkedCache.has(id)) {
        const reached = fortunesOf(id, edges, isFortune, { linked: true });
        linkedCache.set(id, new Set(reached.keys()));
      }
      return linkedCache.get(id);
    }

    /**
     * The names that would give an askable possession's owner away: every
     * entity of its chain but itself, and its fortune's answer.
     *
     * @param {number} id
     * @returns {string[]}
     */
    function ownerNames(id) {
      const { chain, fortune } = askable.get(id);
      const label = entities.get(id).label;
      return [
        ...chain.flatMap((edge) => [
          entities.get(edge.from).label,
          entities.get(edge.to).label,
        ]),
        fortunes.get(fortune).label,
      ].filter((name) => name !== label);
    }

    // « Delphine Arnault », « Groupe Arnault »: a name the masking would cut
    // is the answer in plain sight, so a question never shows it.
    const betraying = new Set(
      [...askable.keys()].filter((id) => {
        const { label } = entities.get(id);
        return redact(label, ownerNames(id)) !== label;
      }),
    );

    const byRef = new Map([...entities.values()].map((e) => [e.ref, e.id]));
    return {
      entities,
      fortunes,
      images,
      askable,
      linked,
      ownerNames,
      betraying,
      byRef,
    };
  }

  /**
   * The fields of a possession a clue shows in a question: the clue's
   * `shows`, without the name when it gives the owner away.
   *
   * @param {ReturnType<typeof snapshot>} data
   * @param {number} id
   * @param {string} clue
   * @returns {ReadonlyArray<string>}
   */
  function shownFields(data, id, clue) {
    const { shows } = CLUES[clue];
    return data.betraying.has(id)
      ? shows.filter((field) => field !== "label")
      : shows;
  }

  /**
   * Whether a possession has a field, as a question would show it.
   *
   * @param {ReturnType<typeof snapshot>} data
   * @param {number} id
   * @param {string} field `label`, `description`, or a code of `IMAGE_KINDS`.
   */
  function hasField(data, id, field) {
    return Object.hasOwn(IMAGE_KINDS, field)
      ? (data.images.get(id)?.has(field) ?? false)
      : Boolean(data.entities.get(id)[field]);
  }

  /**
   * Whether a possession can be shown with a clue: every field the clue
   * needs is there and may be shown, and at least one field is left to show.
   * A name that gives the owner away counts as missing.
   *
   * @param {ReturnType<typeof snapshot>} data
   * @param {number} id
   * @param {string} clue
   */
  function hasClue(data, id, clue) {
    const shown = shownFields(data, id, clue).filter((field) =>
      hasField(data, id, field),
    );
    return (
      shown.length > 0 &&
      CLUES[clue].needs.every((field) => shown.includes(field))
    );
  }

  /**
   * A possession as a clue shows it (`Card`).
   *
   * @param {ReturnType<typeof snapshot>} data
   * @param {number} id
   * @param {string} clue
   * @param {{ masked?: boolean }} [options] `masked: false` for the answer,
   *   which names the owners anyway, and shows every field of the clue.
   * @returns {Card}
   */
  function cardOf(data, id, clue, { masked = true } = {}) {
    const entity = data.entities.get(id);
    const shows = masked ? shownFields(data, id, clue) : CLUES[clue].shows;
    let description = null;
    if (shows.includes("description") && entity.description) {
      const names = masked && data.askable.has(id) ? data.ownerNames(id) : [];
      if (masked && !shows.includes("label")) names.push(entity.label);
      description = redact(entity.description, names);
    }
    const kind = Object.keys(IMAGE_KINDS).find(
      (k) => shows.includes(k) && data.images.get(id)?.has(k),
    );
    const image = kind && data.images.get(id).get(kind);
    return {
      ref: entity.ref,
      category: entity.category,
      label: shows.includes("label") ? entity.label : null,
      description,
      image: image
        ? {
            url: `/images/${image.file}`,
            kind,
            license: image.license,
            author: image.author,
            commons_url: image.commons_url,
          }
        : null,
    };
  }

  /**
   * A fortune as a question offers or shows it.
   *
   * @param {ReturnType<typeof snapshot>} data
   * @param {number} id
   * @returns {FortuneChoice}
   */
  function fortuneOf(data, id) {
    const fortune = data.fortunes.get(id);
    return {
      ref: data.entities.get(id).ref,
      label: fortune.label,
      foreign: fortune.is_foreign === 1,
    };
  }

  /**
   * A copy of a list in random order (Fisher–Yates).
   *
   * @template T
   * @param {Iterable<T>} items
   * @returns {T[]}
   */
  function shuffled(items) {
    const list = [...items];
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  /**
   * A list in random order, then by rank: the lowest rank first, random
   * within a rank.
   *
   * @template T
   * @param {T[]} items
   * @param {(item: T) => number} rank
   */
  function rankedShuffle(items, rank) {
    return shuffled(items).sort((a, b) => rank(a) - rank(b));
  }

  /**
   * Every question the filters allow, each as what it shows (its `ref`, so a
   * game can exclude it) and a way to draw its answers. A question that
   * cannot offer `CHOICES` answers is not among them.
   *
   * @param {ReturnType<typeof snapshot>} data
   * @param {Filters} filters
   * @returns {Array<{ ref: string, draw: () => Question }>}
   */
  function candidates(data, filters) {
    const guess = filters.guess ?? "fortune";
    const clue = filters.clue ?? "all";
    const categories = nonEmpty(filters.categories);
    const fortuneRefs = nonEmpty(filters.fortunes);
    const chosen = (fortune) =>
      !fortuneRefs || fortuneRefs.has(data.entities.get(fortune).ref);

    /** The possessions the filters let a question show or offer. */
    const possessions = [...data.askable.keys()].filter(
      (id) =>
        (!categories || categories.has(data.entities.get(id).category)) &&
        hasClue(data, id, clue),
    );

    if (guess === "fortune") {
      /** The fortunes holding a possession, by its category. */
      const holders = new Map();
      for (const [id, { fortune }] of data.askable) {
        const { category } = data.entities.get(id);
        if (!holders.has(category)) holders.set(category, new Set());
        holders.get(category).add(fortune);
      }
      return possessions.flatMap((id) => {
        const { fortune } = data.askable.get(id);
        if (!chosen(fortune)) return [];
        const linked = data.linked(id);
        const decoys = [...data.fortunes.keys()].filter((f) => !linked.has(f));
        if (decoys.length < CHOICES - 1) return [];
        const { ref, category } = data.entities.get(id);
        const sameCategory = holders.get(category);
        return [
          {
            ref,
            // The chosen fortunes first, then those with a possession of
            // the same category, then any.
            draw: () => ({
              guess,
              clue,
              shown: cardOf(data, id, clue),
              choices: shuffled([
                fortune,
                ...rankedShuffle(
                  decoys,
                  (f) => (chosen(f) ? 0 : 2) + (sameCategory.has(f) ? 0 : 1),
                ).slice(0, CHOICES - 1),
              ]).map((f) => fortuneOf(data, f)),
            }),
          },
        ];
      });
    }

    return [...data.fortunes.keys()].flatMap((fortune) => {
      if (!chosen(fortune)) return [];
      const own = possessions.filter(
        (id) => data.askable.get(id).fortune === fortune,
      );
      const others = possessions.filter((id) => !data.linked(id).has(fortune));
      if (own.length === 0 || others.length < CHOICES - 1) return [];
      return [
        {
          ref: data.entities.get(fortune).ref,
          draw: () => {
            const [right] = shuffled(own);
            const category = data.entities.get(right).category;
            const decoys = rankedShuffle(others, (id) =>
              data.entities.get(id).category === category ? 0 : 1,
            ).slice(0, CHOICES - 1);
            return {
              guess,
              clue,
              shown: fortuneOf(data, fortune),
              choices: shuffled([right, ...decoys]).map((id) =>
                cardOf(data, id, clue),
              ),
            };
          },
        },
      ];
    });
  }

  return {
    /**
     * What the database holds for the filters a page offers: how many
     * possessions can be asked about in each category, and the fortunes,
     * each with its count by category.
     *
     * @returns {{ categories: Record<string, number>,
     *   fortunes: Array<FortuneChoice & { categories: Record<string, number> }> }}
     */
    catalog() {
      const data = snapshot();
      /** @type {Record<string, number>} */
      const categories = {};
      const byFortune = new Map(
        [...data.fortunes.keys()].map((f) => [f, /** @type {any} */ ({})]),
      );
      for (const [id, { fortune }] of data.askable) {
        const { category } = data.entities.get(id);
        categories[category] = (categories[category] ?? 0) + 1;
        const counts = byFortune.get(fortune);
        counts[category] = (counts[category] ?? 0) + 1;
      }
      return {
        categories,
        fortunes: [...byFortune].map(([f, counts]) => ({
          ...fortuneOf(data, f),
          categories: counts,
        })),
      };
    },

    /**
     * How many different questions the filters allow.
     *
     * @param {Filters} [filters]
     * @returns {number}
     */
    poolSize(filters = {}) {
      return candidates(snapshot(), filters).length;
    },

    /**
     * Draws a game's questions, all different. When too few are left once
     * the excluded ones are put aside (the questions of earlier games), the
     * exclusion is dropped, and `recycled` says so.
     *
     * @param {Filters} [filters]
     * @param {{ count?: number, exclude?: Iterable<string> }} [options]
     *   `exclude`: the `ref` of what questions already showed.
     * @returns {{ questions: Question[], recycled: boolean }}
     */
    questions(filters = {}, { count = 10, exclude = [] } = {}) {
      const all = candidates(snapshot(), filters);
      const excluded = new Set(exclude);
      const fresh = all.filter((c) => !excluded.has(c.ref));
      const recycled = fresh.length < count && fresh.length < all.length;
      const pool = recycled ? all : fresh;
      return {
        questions: shuffled(pool)
          .slice(0, count)
          .map((c) => c.draw()),
        recycled,
      };
    },

    /**
     * The answer to a question, or null when there is none: given the
     * possession shown (`guess: "fortune"`), or the fortune shown and the
     * possessions offered (`guess: "possession"`), the one of them that is
     * the fortune's.
     *
     * @param {{ possession: string } | { fortune: string, among: string[] }} asked
     * @returns {Answer | null}
     */
    answer(asked) {
      const data = snapshot();
      let id;
      if ("possession" in asked) {
        id = data.byRef.get(asked.possession);
      } else {
        const fortune = data.byRef.get(asked.fortune);
        id = asked.among
          .map((ref) => data.byRef.get(ref))
          .find((p) => p != null && data.askable.get(p)?.fortune === fortune);
      }
      const owner = id != null && data.askable.get(id);
      if (!owner) return null;
      const fortune = data.fortunes.get(owner.fortune);
      const named = (e) => ({
        ref: data.entities.get(e).ref,
        label: data.entities.get(e).label,
      });
      return {
        possession: cardOf(data, id, "all", { masked: false }),
        fortune: {
          ...fortuneOf(data, owner.fortune),
          source_url: fortune.source_url,
          checked_on: fortune.checked_on,
        },
        chain: owner.chain.map((edge) => ({
          from: named(edge.from),
          to: named(edge.to),
          kind: edge.kind,
          share_pct: edge.share_pct,
          controls: edge.controls === 1,
          start_on: edge.start_on,
          source_url: edge.source_url,
          checked_on: edge.checked_on,
        })),
      };
    },
  };
}

/**
 * A filter list as a set, or null when it filters nothing.
 *
 * @param {string[] | undefined} list
 * @returns {Set<string> | null}
 */
function nonEmpty(list) {
  return list && list.length > 0 ? new Set(list) : null;
}
