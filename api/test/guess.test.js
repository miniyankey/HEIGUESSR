import assert from "node:assert/strict";
import { describe, it } from "node:test";
import mongoose from "mongoose";
import Guess from "../models/guess.js";
import { useTestDatabase } from "./helpers.js";

// The floor validator checks the database: the floor below does not exist, so
// only the errors on the position are kept.
useTestDatabase();

// Validation of the position sent by a player (the route turns these errors
// into 422 responses).
async function positionErrors(position) {
  const guess = new Guess({
    game: new mongoose.Types.ObjectId(),
    player: new mongoose.Types.ObjectId(),
    round: 0,
    floor: new mongoose.Types.ObjectId(),
    position,
    score: 0,
  });
  const error = await guess.validate().catch((err) => err);
  return Object.fromEntries(
    Object.entries(error?.errors ?? {})
      .filter(([path]) => path.startsWith("position"))
      .map(([path, err]) => [path, err.message]),
  );
}

describe("Guess position", () => {
  it("accepts a position inside the plan", async () => {
    assert.deepEqual(await positionErrors({ x: 42.5, y: 73 }), {});
  });

  it("accepts positions on the edges of the plan", async () => {
    assert.deepEqual(await positionErrors({ x: 0, y: 0 }), {});
    assert.deepEqual(await positionErrors({ x: 100, y: 100 }), {});
  });

  it("rejects a position beyond the plan", async () => {
    assert.deepEqual(await positionErrors({ x: 100.1, y: 250 }), {
      "position.x": "X must be between 0 and 100",
      "position.y": "Y must be between 0 and 100",
    });
  });

  it("rejects a negative position", async () => {
    assert.deepEqual(await positionErrors({ x: -1, y: -0.5 }), {
      "position.x": "X must be between 0 and 100",
      "position.y": "Y must be between 0 and 100",
    });
  });

  it("rejects a non-numeric or incomplete position", async () => {
    assert.deepEqual(await positionErrors({ x: "left" }), {
      "position.x": "X must be a number",
      "position.y": "Y is required",
    });
  });

  it("rejects a missing position", async () => {
    assert.deepEqual(await positionErrors(undefined), { position: "Position is required" });
  });
});
