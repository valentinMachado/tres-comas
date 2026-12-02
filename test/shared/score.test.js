import { test } from "node:test";
import assert from "node:assert/strict";
import { GAME, POINTS, pointsFor, tally } from "../../src/shared/score.js";

test("a game is 10 questions of 15 seconds", () => {
  assert.deepEqual({ ...GAME }, { questions: 10, seconds: 15 });
});

test("a right answer earns more with time left and a longer streak", () => {
  assert.equal(pointsFor(0, 1), POINTS.right);
  assert.equal(pointsFor(GAME.seconds, 1), POINTS.right + POINTS.time);
  assert.ok(pointsFor(10, 1) > pointsFor(5, 1));
  assert.ok(pointsFor(5, 3) > pointsFor(5, 2));
  // Time is brought within the clock.
  assert.equal(pointsFor(99, 1), pointsFor(GAME.seconds, 1));
  assert.equal(pointsFor(-3, 1), pointsFor(0, 1));
});

test("the streak multiplies up to its cap", () => {
  const capped = Math.round(POINTS.right * POINTS.streakCap);
  assert.equal(pointsFor(0, 50), capped);
  assert.equal(
    pointsFor(0, 2),
    Math.round(POINTS.right * (1 + POINTS.streakStep)),
  );
});

test("a game's tally follows its answers: a miss ends the streak", () => {
  const { score, right, streak, best, points } = tally([
    { right: true, secondsLeft: 15 },
    { right: true, secondsLeft: 0 },
    { right: false, secondsLeft: 4 },
    { right: true, secondsLeft: 0 },
  ]);
  assert.deepEqual(points, [
    pointsFor(15, 1),
    pointsFor(0, 2),
    0,
    pointsFor(0, 1),
  ]);
  assert.equal(
    score,
    points.reduce((a, b) => a + b),
  );
  assert.equal(right, 3);
  assert.equal(streak, 1);
  assert.equal(best, 2);
  assert.deepEqual(tally([]), {
    score: 0,
    right: 0,
    streak: 0,
    best: 0,
    points: [],
  });
});
