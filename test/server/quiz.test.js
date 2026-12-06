import { after, test } from "node:test";
import assert from "node:assert/strict";
import { CHOICES, createQuiz } from "../../src/server/quiz.js";
import { MASK } from "../../src/shared/text.js";
import { quizDatabase, seededRandom } from "../helpers/quiz.js";

const db = quizDatabase();
const quiz = createQuiz(db, { random: seededRandom() });
after(() => db.close());

/** Who owns each askable possession of the test database. */
const OWNER = {
  Q11: "Q1",
  Q12: "Q3",
  Q13: "Q4",
  Q14: "Q4",
  Q15: "Q2",
  Q18: "Q1",
  Q21: "Q1",
};

/** Fortunes linked to a possession without owning it: never a wrong answer. */
const LINKED = { Q14: ["Q5"], Q21: ["Q2"] };

/** Every question the filters allow, drawn at once. */
const allQuestions = (filters = {}) =>
  quiz.questions(filters, { count: 100 }).questions;

test("only a possession with one fortune, through showable current edges, is asked", () => {
  const shown = allQuestions().map((q) => q.shown.ref);
  assert.deepEqual(shown.sort(), Object.keys(OWNER).sort());
  assert.equal(quiz.poolSize(), Object.keys(OWNER).length);
});

test("a question offers its fortune among four, never one linked to the possession", () => {
  for (let i = 0; i < 20; i++) {
    for (const q of allQuestions()) {
      const refs = q.choices.map((c) => c.ref);
      assert.equal(refs.length, CHOICES);
      assert.equal(new Set(refs).size, CHOICES);
      assert.ok(refs.includes(OWNER[q.shown.ref]), q.shown.ref);
      for (const linked of LINKED[q.shown.ref] ?? []) {
        assert.ok(
          !refs.includes(linked),
          `${linked} offered for ${q.shown.ref}`,
        );
      }
    }
  }
});

test("a fortune choice carries the ranking's words, and whether it is foreign", () => {
  const choices = allQuestions().flatMap((q) => q.choices);
  assert.deepEqual(
    choices.find((c) => c.ref === "Q1"),
    { ref: "Q1", label: "Personne Un et sa famille", foreign: false },
  );
  assert.equal(choices.find((c) => c.ref === "Q5")?.foreign, true);
});

test("a game's questions are all different, and exclude what earlier games showed", () => {
  const { questions, recycled } = quiz.questions({}, { count: 5 });
  assert.equal(questions.length, 5);
  assert.equal(new Set(questions.map((q) => q.shown.ref)).size, 5);
  assert.equal(recycled, false);

  const next = quiz.questions(
    {},
    { count: 2, exclude: questions.map((q) => q.shown.ref) },
  );
  assert.equal(next.recycled, false);
  for (const q of next.questions) {
    assert.ok(!questions.some((p) => p.shown.ref === q.shown.ref));
  }
});

test("too few questions left once excluded: the exclusion is dropped, and said", () => {
  const { questions, recycled } = quiz.questions(
    {},
    { count: 5, exclude: ["Q11", "Q12", "Q13", "Q14"] },
  );
  assert.equal(recycled, true);
  assert.equal(questions.length, 5);
});

test("the categories filter what is shown, any of them", () => {
  const shown = (categories) =>
    allQuestions({ categories })
      .map((q) => q.shown.ref)
      .sort();
  assert.deepEqual(shown(["media"]), ["Q11", "Q12", "Q14", "Q21"]);
  assert.deepEqual(shown(["retail", "family"]), ["Q15", "Q18"]);
  assert.equal(quiz.poolSize({ categories: ["wine"] }), 0);
});

test("the fortunes filter the right answers, and come first among the wrong ones", () => {
  const questions = allQuestions({ fortunes: ["Q4"] });
  assert.deepEqual(questions.map((q) => q.shown.ref).sort(), ["Q13", "Q14"]);

  // Every chosen fortune not linked to the possession is offered.
  for (const q of allQuestions({ fortunes: ["Q1", "Q2", "Q3"] })) {
    const refs = q.choices.map((c) => c.ref);
    for (const ref of ["Q1", "Q2", "Q3"]) {
      if (!(LINKED[q.shown.ref] ?? []).includes(ref)) {
        assert.ok(refs.includes(ref), `${ref} missing for ${q.shown.ref}`);
      }
    }
  }
});

test("a clue shows only its fields, and only possessions having them are asked", () => {
  const byLogo = allQuestions({ clue: "logo" });
  assert.deepEqual(
    byLogo.map((q) => q.shown.ref),
    ["Q11"],
  );
  assert.deepEqual(byLogo[0].shown, {
    ref: "Q11",
    category: "media",
    label: null,
    description: null,
    image: {
      url: "/images/Q11-logo-0123456789ab.png",
      kind: "logo",
      license: "Public domain",
      author: null,
      commons_url: "https://commons.wikimedia.org/wiki/File:A.svg",
    },
  });
  // Q11's picture has no licence: never sent.
  assert.deepEqual(
    allQuestions({ clue: "picture" }).map((q) => q.shown.ref),
    ["Q12"],
  );
  const named = allQuestions({ clue: "label" }).find(
    (q) => q.shown.ref === "Q12",
  );
  assert.equal(named.shown.label, "La Chaîne");
  assert.equal(named.shown.image, null);
});

test("a description has its owners masked, and its own name when the clue hides it", () => {
  const card = (clue, ref) =>
    allQuestions({ clue }).find((q) => q.shown.ref === ref).shown;
  assert.equal(
    card("all", "Q11").description,
    `quotidien économique de ${MASK}`,
  );
  assert.equal(card("all", "Q13").description, `opérateur de ${MASK}`);
  assert.equal(card("all", "Q14").description, "Le Soir, quotidien du soir");
  assert.equal(card("description", "Q14").label, null);
  assert.equal(
    card("description", "Q14").description,
    `${MASK}, quotidien du soir`,
  );
  // Without a description, a possession cannot be asked by it.
  assert.ok(
    !allQuestions({ clue: "description" }).some((q) => q.shown.ref === "Q12"),
  );
});

test("the other way, a fortune is shown and one of the possessions offered is theirs", () => {
  for (let i = 0; i < 20; i++) {
    for (const q of allQuestions({ guess: "possession" })) {
      assert.equal(q.guess, "possession");
      assert.equal(q.choices.length, CHOICES);
      const theirs = q.choices.filter((c) => OWNER[c.ref] === q.shown.ref);
      assert.equal(theirs.length, 1, q.shown.ref);
      for (const c of q.choices) {
        assert.ok(!(LINKED[c.ref] ?? []).includes(q.shown.ref), c.ref);
      }
    }
  }
  // Q5 controls nothing: never shown.
  const shown = allQuestions({ guess: "possession" }).map((q) => q.shown.ref);
  assert.deepEqual(shown.sort(), ["Q1", "Q2", "Q3", "Q4"]);
});

test("the other way, the filters and the clue bear on the possessions offered", () => {
  const questions = allQuestions({
    guess: "possession",
    categories: ["media"],
    fortunes: ["Q4"],
  });
  assert.equal(questions.length, 1);
  assert.equal(questions[0].shown.ref, "Q4");
  for (const c of questions[0].choices) assert.equal(c.category, "media");
  assert.equal(quiz.poolSize({ guess: "possession", clue: "logo" }), 0);
});

/**
 * A source of the test data, as the API sends it.
 *
 * @param {string} url
 * @param {string} checked_on
 * @param {string[]} establishes
 */
function sourceOf(url, checked_on, establishes) {
  return { url, title: null, published_on: null, checked_on, establishes };
}

test("the answer gives the fortune and the chain, each link with its sources", () => {
  const answer = quiz.answer({ possession: "Q11" });
  assert.deepEqual(answer.fortune, {
    ref: "Q1",
    label: "Personne Un et sa famille",
    foreign: false,
    sources: [sourceOf("https://example.org/ranking", "2026-11-01", ["fact"])],
  });
  assert.equal(answer.possession.label, "Le Quotidien");
  // The answer names the owners: its description is not masked.
  assert.equal(
    answer.possession.description,
    "quotidien économique de Holdingco",
  );
  assert.deepEqual(answer.chain, [
    {
      from: { ref: "Q10", label: "Holdingco" },
      to: { ref: "Q11", label: "Le Quotidien" },
      kind: "owns",
      share_pct: 100,
      controls: true,
      start_on: "2007",
      price: { amount: 150_000_000, currency: "EUR" },
      sources: [
        sourceOf("https://example.org/article", "2026-12-01", [
          "fact",
          "controls",
          "share_pct",
          "start_on",
          "price_amount",
        ]),
      ],
    },
    {
      from: { ref: "Q1", label: "Personne Un" },
      to: { ref: "Q10", label: "Holdingco" },
      kind: "owns",
      share_pct: 48,
      controls: true,
      start_on: "1989",
      price: null,
      sources: [
        sourceOf("https://example.org/article", "2026-12-01", [
          "fact",
          "controls",
          "start_on",
        ]),
        sourceOf("https://example.org/report", "2026-12-02", ["share_pct"]),
      ],
    },
  ]);
});

test("a value no source establishes never reaches the player", () => {
  const [link] = quiz.answer({ possession: "Q13" }).chain;
  assert.equal(link.share_pct, null);
  assert.equal(link.controls, true);
  const [priced] = quiz.answer({ possession: "Q14" }).chain;
  assert.equal(priced.price, null, "a price no source establishes");
});

test("a relative's answer is the family, through the kinship edge", () => {
  const answer = quiz.answer({ possession: "Q18" });
  assert.equal(answer.fortune.ref, "Q1");
  assert.equal(answer.chain[0].kind, "parent_of");
});

test("no answer about what cannot be asked", () => {
  for (const possession of ["Q10", "Q16", "Q17", "Q19", "Q1", "Q999"]) {
    assert.equal(quiz.answer({ possession }), null, possession);
  }
});

test("the other way, the answer is the one of the possessions offered that is theirs", () => {
  const answer = quiz.answer({
    fortune: "Q4",
    among: ["Q11", "Q14", "Q15", "Q12"],
  });
  assert.equal(answer.possession.ref, "Q14");
  assert.equal(answer.fortune.ref, "Q4");
  assert.equal(quiz.answer({ fortune: "Q4", among: ["Q11", "Q15"] }), null);
});

test("the catalog counts the askable possessions by category and by fortune", () => {
  const catalog = quiz.catalog();
  assert.deepEqual(catalog.categories, {
    media: 4,
    industry: 1,
    retail: 1,
    family: 1,
  });
  const byRef = Object.fromEntries(catalog.fortunes.map((f) => [f.ref, f]));
  assert.deepEqual(byRef.Q1.categories, { media: 2, family: 1 });
  assert.deepEqual(byRef.Q5, {
    ref: "Q5",
    label: "Personne Cinq",
    foreign: true,
    categories: {},
  });
});

test("too few fortunes to offer four answers: no question", () => {
  const small = quizDatabase();
  small.exec(`
    DELETE FROM source WHERE fortune_id IN (3, 4, 5);
    DELETE FROM fortune WHERE entity_id IN (3, 4, 5);
  `);
  try {
    assert.equal(createQuiz(small).poolSize(), 0);
    assert.equal(createQuiz(small).poolSize({ guess: "possession" }), 0);
  } finally {
    small.close();
  }
});

test("a name giving its owner away is never shown in a question, either way", () => {
  const betrayed = quizDatabase();
  betrayed.exec(`
    INSERT INTO entity (id, qid, kind, category, label, description) VALUES
      (22, 'Q22', 'person', 'family', 'Benjamin Quatre', 'héritier de Personne Quatre'),
      (23, 'Q23', 'company', 'industry', 'Groupe Quatre', NULL);
    INSERT INTO edge (id, from_id, to_id, kind, share_pct, controls, status, origin) VALUES
      (22, 4, 22, 'parent_of', NULL, 0, 'confirmed', 'curation'),
      (23, 4, 23, 'owns', 100, 1, 'confirmed', 'curation');
    INSERT INTO source (edge_id, position, url, checked_on, establishes) VALUES
      (22, 1, 'https://example.org/article', '2026-12-01', '["fact"]'),
      (23, 1, 'https://example.org/article', '2026-12-01', '["fact","controls","share_pct"]');
  `);
  try {
    const own = createQuiz(betrayed, { random: seededRandom() });
    const shown = (filters) =>
      own
        .questions(filters, { count: 100 })
        .questions.map((q) => q.shown)
        .filter((card) => ["Q22", "Q23"].includes(card.ref));

    // Shown by what is left: its description, both names masked.
    assert.deepEqual(shown({}), [
      {
        ref: "Q22",
        category: "family",
        label: null,
        description: `héritier de ${MASK}`,
        image: null,
      },
    ]);
    // Asked by its name, or with nothing else to show: not asked.
    assert.deepEqual(shown({ clue: "label" }), []);
    assert.deepEqual(
      shown({ clue: "description" }).map((c) => c.ref),
      ["Q22"],
    );

    // Offered among four, the name is hidden all the same.
    const offered = own
      .questions({ guess: "possession" }, { count: 100 })
      .questions.flatMap((q) => q.choices)
      .filter((card) => card.ref === "Q22");
    assert.ok(offered.length > 0);
    for (const card of offered) assert.equal(card.label, null);
    assert.ok(
      !own
        .questions({ guess: "possession" }, { count: 100 })
        .questions.some((q) => q.choices.some((c) => c.ref === "Q23")),
    );

    // The answer names it.
    assert.equal(
      own.answer({ possession: "Q22" }).possession.label,
      "Benjamin Quatre",
    );
    assert.equal(
      own.answer({ possession: "Q23" }).possession.label,
      "Groupe Quatre",
    );
  } finally {
    betrayed.close();
  }
});
