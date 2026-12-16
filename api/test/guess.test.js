import assert from "node:assert/strict";
import { describe, it } from "node:test";
import mongoose from "mongoose";
import Guess from "../models/guess.js";

// Validation of the position sent by a player. validateSync runs the
// synchronous validators only (min, max, required, cast): no database needed.
// The route will turn these errors into 422 responses.
function positionErrors(position) {
  const guess = new Guess({
    game: new mongoose.Types.ObjectId(),
    player: new mongoose.Types.ObjectId(),
    round: 0,
    floor: new mongoose.Types.ObjectId(),
    position,
    score: 0,
  });
  const error = guess.validateSync();
  return Object.fromEntries(
    Object.entries(error?.errors ?? {})
      .filter(([path]) => path.startsWith("position"))
      .map(([path, err]) => [path, err.message]),
  );
}

describe("Guess position", () => {
  it("accepts a position inside the plan", () => {
    assert.deepEqual(positionErrors({ x: 42.5, y: 73 }), {});
  });

  it("accepts positions on the edges of the plan", () => {
    assert.deepEqual(positionErrors({ x: 0, y: 0 }), {});
    assert.deepEqual(positionErrors({ x: 100, y: 100 }), {});
  });

  it("rejects a position beyond the plan", () => {
    assert.deepEqual(positionErrors({ x: 100.1, y: 250 }), {
      "position.x": "X must be between 0 and 100",
      "position.y": "Y must be between 0 and 100",
    });
  });

  it("rejects a negative position", () => {
    assert.deepEqual(positionErrors({ x: -1, y: -0.5 }), {
      "position.x": "X must be between 0 and 100",
      "position.y": "Y must be between 0 and 100",
    });
  });

  it("rejects a non-numeric or incomplete position", () => {
    assert.deepEqual(positionErrors({ x: "left" }), {
      "position.x": "X must be a number",
      "position.y": "Y is required",
    });
  });

  it("rejects a missing position", () => {
    assert.deepEqual(positionErrors(undefined), { position: "Position is required" });
  });
});
