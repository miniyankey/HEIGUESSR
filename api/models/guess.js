import mongoose from "mongoose";
import { positionSchema } from "./position.js";
import { referenceTo } from "./validators.js";

// The answer of a player for one round of a game: the floor they chose and
// where they clicked on its plan. Distance and score are computed by the
// server (see lib/score.js), never sent by the client.
const guessSchema = new mongoose.Schema(
  {
    // Set by the server from the URL (/games/:id/guesses)
    game: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Game",
      required: true,
    },
    // Set by the server from the token
    player: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    // Set by the server: index of the game's current round (0 = first round)
    round: {
      type: Number,
      required: true,
      min: 0,
    },
    floor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Floor",
      required: [true, "Floor is required"],
      cast: "Floor must be a valid ID",
      validate: referenceTo("Floor", "Floor must reference an existing floor"),
    },
    position: {
      type: positionSchema,
      required: [true, "Position is required"],
    },
    // In % of the plan; null when the player chose the wrong floor
    distance: {
      type: Number,
      default: null,
      min: 0,
    },
    score: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  },
);

// One guess per player and per round (a second one is a 409)
guessSchema.index({ game: 1, round: 1, player: 1 }, { unique: true });

export default mongoose.model("Guess", guessSchema);
