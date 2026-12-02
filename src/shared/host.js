import { frenchDate } from "./format.js";

/**
 * The host's lines, after each answer and at the end of a game: the satire of
 * the show (CLAUDE.md rule 2). The joke is in the tone only: a line asserts no
 * fact but the ones filled into it from the answer (`factsOf`), each of them
 * sourced on the same screen. Keyed by category and outcome
 * (management/design-donnees.md, « Décisions de P5 »), French, the text the
 * players read. Pure, so the page draws them and the tests check every line.
 *
 * A template names its facts between braces: `{possession}`, `{fortune}`,
 * `{since}`. A line needing a fact the answer lacks is not drawn.
 */

/** How an answer went: right, wrong, or the time ran out. */
export const OUTCOMES = Object.freeze(["right", "wrong", "timeout"]);

/**
 * Lines for any category, drawn along with the category's own.
 *
 * @type {Readonly<Record<string, ReadonlyArray<string>>>}
 */
export const COMMON_LINES = Object.freeze({
  right: Object.freeze([
    "Exact. Le ruissellement remonte bien jusqu'à {fortune}.",
    "Bonne réponse : {possession}, c'est {fortune}. Vous avez trouvé la source.",
    "Exact : {possession} est à {fortune} depuis {since}. Vous, vous venez de l'apprendre ; eux, ils le savaient.",
  ]),
  wrong: Object.freeze([
    "Non : {possession} est à {fortune}. Le ruissellement vous a éclaboussé.",
    "Raté. C'était {fortune}. La source est juste en dessous, elle.",
    "Non : {fortune}, depuis {since}. Il était temps de le savoir.",
  ]),
  timeout: Object.freeze([
    "Le temps est écoulé. {possession} : {fortune}. Pendant ce temps-là, ça a ruisselé, mais pas vers vous.",
    "Trop tard. C'était {fortune}.",
  ]),
});

/**
 * Lines by category code (`CATEGORIES`), then by outcome.
 *
 * @type {Readonly<Record<string, Readonly<Record<string, ReadonlyArray<string>>>>>}
 */
export const CATEGORY_LINES = Object.freeze({
  media: Object.freeze({
    right: Object.freeze([
      "Bien vu : {possession} est à {fortune}. Pour l'indépendance éditoriale, voyez avec l'actionnaire.",
      "Exact. {possession}, propriété de {fortune}. Vous l'aviez lu dans la presse… laquelle, au fait ?",
    ]),
    wrong: Object.freeze([
      "Raté : {possession} est à {fortune}. Ce n'était pas en une, on vous excuse.",
      "Non, {possession} appartient à {fortune}. On vous l'aurait bien dit à l'antenne, mais ce n'était pas au conducteur.",
    ]),
    timeout: Object.freeze([
      "Temps écoulé. {possession} est à {fortune} : le silence aussi, c'est une ligne éditoriale.",
      "Trop tard. Qui possède {possession} ? {fortune}. Désormais, vous savez d'où vous parle votre journal.",
    ]),
  }),
  luxury: Object.freeze({
    right: Object.freeze([
      "Bravo. {possession}, c'est {fortune}. Le savoir ne coûte rien, c'est bien la seule chose ici.",
      "Exact : {fortune}. Vous avez l'œil, à défaut d'avoir le sac.",
    ]),
    wrong: Object.freeze([
      "Hélas, {possession} est à {fortune}. Le luxe, c'est aussi de ne pas savoir à qui l'on paie.",
      "Non : {fortune}. Toutes ces maisons se ressemblent, c'est un peu le principe des groupes.",
    ]),
    timeout: Object.freeze([
      "Le temps, c'est de l'argent, et vous venez d'en perdre. {possession} : {fortune}.",
      "Trop tard : {possession}, c'est {fortune}. Le luxe prend son temps, pas le chronomètre.",
    ]),
  }),
  retail: Object.freeze({
    right: Object.freeze([
      "Exact, {possession} est à {fortune}. Chaque passage en caisse remonte bien quelque part.",
      "Bien joué. {fortune}, rayon {possession}. Votre fidélité est récompensée, ailleurs.",
    ]),
    wrong: Object.freeze([
      "Non, c'est {fortune}. Pourtant, vous y faites peut-être vos courses.",
      "Raté : {possession} est à {fortune}. Le ticket de caisse ne le précise pas.",
    ]),
    timeout: Object.freeze([
      "Temps écoulé. {possession} est à {fortune}. Le magasin, lui, est toujours ouvert.",
      "Trop tard. {fortune}, pour {possession}. Pensez à la caisse automatique.",
    ]),
  }),
  sport: Object.freeze({
    right: Object.freeze([
      "But ! {possession}, c'est {fortune}. Le mercato des actionnaires n'a pas de secret pour vous.",
      "Exact. {fortune} et {possession} : l'amour du maillot, à l'échelle d'un groupe.",
    ]),
    wrong: Object.freeze([
      "Hors-jeu : {possession} est à {fortune}.",
      "Carton jaune. Le propriétaire de {possession}, c'est {fortune}. Regardez mieux la tribune présidentielle.",
    ]),
    timeout: Object.freeze([
      "Coup de sifflet final. {possession} : {fortune}.",
      "Temps réglementaire écoulé. {possession} est à {fortune}, pas de prolongations.",
    ]),
  }),
  wine: Object.freeze({
    right: Object.freeze([
      "Santé ! {possession} est à {fortune}. Un grand cru, et une grande fortune.",
      "Exact. {fortune}, propriétaire de {possession}. Ça ruisselle, mais en bouteille.",
    ]),
    wrong: Object.freeze([
      "Non, {possession} est à {fortune}. À consommer avec modération, la propriété foncière aussi.",
      "Raté : {fortune}. Le terroir, c'est aussi celui de l'actionnariat.",
    ]),
    timeout: Object.freeze([
      "Le temps de décanter, et c'est fini : {possession} est à {fortune}.",
      "Trop tard. {possession} : {fortune}. La garde, ça se respecte, pas le chrono.",
    ]),
  }),
  art: Object.freeze({
    right: Object.freeze([
      "Exact. {possession}, c'est {fortune}. L'art est à tout le monde, les fondations un peu moins.",
      "Bravo : {fortune}. Le mécénat a des visages, en voici un.",
    ]),
    wrong: Object.freeze([
      "Non, {possession} relève de {fortune}. La culture, ça s'apprend ; la collection, ça s'achète.",
      "Raté : {fortune}. Lisez les cartels, le nom du donateur y est souvent.",
    ]),
    timeout: Object.freeze([
      "Temps écoulé. {possession} : {fortune}. Entrée libre, sortie aussi.",
      "Trop tard, le musée ferme. {possession} est à {fortune}.",
    ]),
  }),
  prestige: Object.freeze({
    right: Object.freeze([
      "Exact, {possession} est à {fortune}. Vous ne serez pas invité, mais vous savez.",
      "Bien vu : {fortune}. Le patrimoine, ça se visite, de l'extérieur.",
    ]),
    wrong: Object.freeze([
      "Non : {fortune}. Ne vous en faites pas, le cadastre ne fait pas de quiz non plus.",
      "Raté. {possession} appartient à {fortune}. La grille était fermée, on vous excuse.",
    ]),
    timeout: Object.freeze([
      "Temps écoulé. {possession} : {fortune}. Le gardien vous raccompagne.",
      "Trop tard. {fortune}, pour {possession}. Ici, même le silence est en pierre de taille.",
    ]),
  }),
  industry: Object.freeze({
    right: Object.freeze([
      "Exact. {possession} est à {fortune}. Derrière l'usine, il y a toujours un étage de plus.",
      "Bravo, {fortune}. Vous lisez les organigrammes comme d'autres les romans.",
    ]),
    wrong: Object.freeze([
      "Non, c'est {fortune}. Les holdings en cascade, ça brouille la vue : c'est tout le jeu.",
      "Raté : {possession} remonte à {fortune}. Le ruissellement coule dans l'autre sens, vous l'aviez oublié.",
    ]),
    timeout: Object.freeze([
      "Temps écoulé. {possession} : {fortune}. La chaîne de production ne s'arrête pas pour vous.",
      "Trop tard. {fortune}, tout en haut de {possession}.",
    ]),
  }),
  food: Object.freeze({
    right: Object.freeze([
      "Exact. {possession}, c'est {fortune}. Vous savez désormais qui remercier au petit-déjeuner.",
      "Bien vu : {fortune}. Dans l'assiette, la marque ; au-dessus, l'actionnaire.",
    ]),
    wrong: Object.freeze([
      "Non, {possession} est à {fortune}. Lisez l'étiquette, tout en bas, en tout petit… non, même pas.",
      "Raté : {fortune}. Le nom du propriétaire n'est pas dans la liste des ingrédients.",
    ]),
    timeout: Object.freeze([
      "Temps écoulé : {possession} est à {fortune}. À consommer avant la fin du chrono.",
      "Trop tard. {fortune}, pour {possession}. Ça a refroidi.",
    ]),
  }),
  finance: Object.freeze({
    right: Object.freeze([
      "Exact. {possession} est à {fortune}. L'argent fait des petits, et des filiales.",
      "Bravo : {fortune}. Vous suivez l'argent, c'est la base.",
    ]),
    wrong: Object.freeze([
      "Non, c'est {fortune}. La finance n'est pas toujours transparente ; le quiz l'est : voici la source.",
      "Raté : {possession} est à {fortune}. Retour à la case départ, sans les intérêts.",
    ]),
    timeout: Object.freeze([
      "Temps écoulé. {possession} : {fortune}. Le marché, lui, n'a pas attendu.",
      "Trop tard. {fortune}. Les intérêts courent, le chrono aussi.",
    ]),
  }),
  family: Object.freeze({
    right: Object.freeze([
      "Exact. {possession}, côté {fortune}. Le ruissellement, en famille, ça s'appelle l'héritage.",
      "Bien vu : {fortune}. La transmission, sujet que vous maîtrisez.",
    ]),
    wrong: Object.freeze([
      "Non : {possession}, c'est {fortune}. L'arbre généalogique est juste en dessous, sources comprises.",
      "Raté : {fortune}. On ne choisit pas sa famille, mais on peut la deviner.",
    ]),
    timeout: Object.freeze([
      "Temps écoulé. {possession} : {fortune}. Le temps passe, les patrimoines restent.",
      "Trop tard. {possession}, côté {fortune}. Le temps, c'est bien la seule chose qui ne s'hérite pas.",
    ]),
  }),
});

/**
 * Lines for a run of right answers, by its length: said once, when the run
 * reaches it.
 *
 * @type {Readonly<Record<number, string>>}
 */
export const STREAK_LINES = Object.freeze({
  3: "Trois d'affilée. Vous les connaissez mieux qu'ils ne vous connaissent.",
  5: "Cinq de suite ! À ce rythme, vous allez finir actionnaire.",
  10: "Dix d'affilée. Vous travaillez au fisc ?",
});

/**
 * The end of a game, by the share of right answers: the first whose `from`
 * the share reaches.
 *
 * @type {ReadonlyArray<Readonly<{ from: number, line: string }>>}
 */
export const VERDICTS = Object.freeze([
  Object.freeze({
    from: 1,
    line: "Sans faute. Vous êtes mûr pour le conseil d'administration.",
  }),
  Object.freeze({
    from: 0.7,
    line: "Belle partie. Vous savez qui tient quoi ; reste à savoir quoi en faire.",
  }),
  Object.freeze({
    from: 0.4,
    line: "Pas mal. Une bonne partie du ruissellement est remontée jusqu'à sa source.",
  }),
  Object.freeze({
    from: Number.MIN_VALUE,
    line: "Quelques gouttes seulement. Le ruissellement, c'est comme ça : peu arrive en bas.",
  }),
  Object.freeze({
    from: 0,
    line: "Zéro. Rassurez-vous, ce n'est pas vous qu'on attendait au sommet.",
  }),
]);

/**
 * The facts a line may name, from an answer of `/api/answer` (docs/API.md):
 * the possession, its fortune, and `since` only when the fortune holds it
 * directly, by an ownership with a start date (through a holding, the
 * holding's date is not the fortune's).
 *
 * @param {{ possession: { label: string }, fortune: { label: string },
 *   chain: ReadonlyArray<{ kind: string, start_on: string | null }> }} answer
 * @returns {Record<string, string | null>}
 */
export function factsOf(answer) {
  const [link] = answer.chain;
  const direct = answer.chain.length === 1 && link.kind === "owns";
  return {
    possession: answer.possession.label,
    fortune: answer.fortune.label,
    since: direct && link.start_on ? frenchDate(link.start_on) : null,
  };
}

/**
 * A template with its facts filled in, or null when one of them is missing.
 *
 * @param {string} template
 * @param {Record<string, string | null>} facts
 * @returns {string | null}
 */
export function fill(template, facts) {
  let missing = false;
  const line = template.replace(/\{(\w+)\}/g, (_, name) => {
    const value = facts[name];
    if (value == null || value === "") missing = true;
    return value ?? "";
  });
  return missing ? null : line;
}

/**
 * What the host says after an answer: a line of its category or a common one,
 * drawn at random among those whose facts are known, then the streak's line
 * when the run has just reached one.
 *
 * @param {object} said
 * @param {string} said.outcome One of `OUTCOMES`.
 * @param {string} said.category A code of `CATEGORIES`.
 * @param {Record<string, string | null>} said.facts From `factsOf`.
 * @param {number} said.streak The run of right answers, this one included.
 * @param {() => number} [random] As `Math.random`.
 * @returns {string[]}
 */
export function hostLines(
  { outcome, category, facts, streak },
  random = Math.random,
) {
  const templates = [
    ...(CATEGORY_LINES[category]?.[outcome] ?? []),
    ...(COMMON_LINES[outcome] ?? []),
  ];
  const lines = templates
    .map((template) => fill(template, facts))
    .filter((line) => line !== null);
  const said = lines.length ? [lines[Math.floor(random() * lines.length)]] : [];
  if (outcome === "right" && Object.hasOwn(STREAK_LINES, streak)) {
    said.push(STREAK_LINES[streak]);
  }
  return said;
}

/**
 * The host's verdict at the end of a game.
 *
 * @param {number} right
 * @param {number} asked
 * @returns {string}
 */
export function verdictOf(right, asked) {
  const share = asked > 0 ? right / asked : 0;
  return VERDICTS.find(({ from }) => share >= from).line;
}
