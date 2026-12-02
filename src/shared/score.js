/**
 * A game of the four-choice mode and how it is scored: management/
 * design-donnees.md, « 10 questions, 15 s », score raised by the time left and
 * the streak. Pure, so the page scores a game and the tests check the rule.
 */

/** A game's length and each question's time. */
export const GAME = Object.freeze({ questions: 10, seconds: 15 });

/**
 * What a right answer earns: `right` points, plus up to `time` points for the
 * time left, the whole multiplied by the streak: `streakStep` more for each
 * right answer in a row before this one, up to `streakCap` times. A wrong
 * answer, or none, earns nothing and ends the streak.
 */
export const POINTS = Object.freeze({
  right: 100,
  time: 100,
  streakStep: 0.25,
  streakCap: 2,
});

/**
 * The points of a right answer.
 *
 * @param {number} secondsLeft Of `GAME.seconds`; brought between 0 and it.
 * @param {number} streak The right answers in a row, this one included.
 * @returns {number}
 */
export function pointsFor(secondsLeft, streak) {
  const left = Math.min(Math.max(secondsLeft / GAME.seconds, 0), 1);
  const multiplier = Math.min(
    1 + POINTS.streakStep * Math.max(streak - 1, 0),
    POINTS.streakCap,
  );
  return Math.round((POINTS.right + POINTS.time * left) * multiplier);
}

/**
 * One answer of a game: whether it was right, and the seconds left when it
 * was given (0 when the time ran out).
 *
 * @typedef {object} Result
 * @property {boolean} right
 * @property {number} secondsLeft
 */

/**
 * A game's running score, worked out from its answers so far: the page keeps
 * the answers, never a total that could disagree with them.
 *
 * @param {ReadonlyArray<Result>} results In the order given.
 * @returns {{ score: number, right: number, streak: number, best: number,
 *   points: number[] }} `streak` is the current run of right answers, `best`
 *   the longest; `points` what each answer earned.
 */
export function tally(results) {
  let score = 0;
  let right = 0;
  let streak = 0;
  let best = 0;
  const points = [];
  for (const result of results) {
    streak = result.right ? streak + 1 : 0;
    best = Math.max(best, streak);
    const earned = result.right ? pointsFor(result.secondsLeft, streak) : 0;
    if (result.right) right++;
    score += earned;
    points.push(earned);
  }
  return { score, right, streak, best, points };
}
