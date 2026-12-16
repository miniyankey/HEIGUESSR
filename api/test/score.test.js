import assert from "node:assert/strict";
import { describe, it } from "node:test";
import mongoose from "mongoose";
import { distanceBetween, MAX_SCORE, scoreGuess } from "../lib/score.js";

describe("distanceBetween", () => {
  it("returns the euclidean distance in % of the plan", () => {
    assert.equal(distanceBetween({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
  });
});

describe("scoreGuess", () => {
  const floor = new mongoose.Types.ObjectId();
  const spotPosition = { x: 50, y: 50 };

  it("gives the maximum score to a perfect guess", () => {
    const result = scoreGuess({
      guessFloor: floor,
      guessPosition: { x: 50, y: 50 },
      spotFloor: new mongoose.Types.ObjectId(floor.toString()),
      spotPosition,
    });
    assert.deepEqual(result, { distance: 0, score: MAX_SCORE });
  });

  it("gives a lower score to a farther guess", () => {
    const near = scoreGuess({
      guessFloor: floor,
      guessPosition: { x: 53, y: 54 },
      spotFloor: floor,
      spotPosition,
    });
    const far = scoreGuess({
      guessFloor: floor,
      guessPosition: { x: 80, y: 90 },
      spotFloor: floor,
      spotPosition,
    });
    assert.equal(near.distance, 5);
    assert.equal(near.score, 3033);
    assert.ok(far.score < near.score);
  });

  it("gives 0 and no distance to a guess on another floor", () => {
    const result = scoreGuess({
      guessFloor: new mongoose.Types.ObjectId(),
      guessPosition: { x: 50, y: 50 },
      spotFloor: floor,
      spotPosition,
    });
    assert.deepEqual(result, { distance: null, score: 0 });
  });
});
