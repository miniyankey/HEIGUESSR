import crypto from "node:crypto";
import mongoose from "mongoose";
import { referenceTo } from "./validators.js";

export const GAME_STATUSES = ["waiting", "playing", "finished"];
// Align with the mockup (screen 12c) if the design shows another limit
export const MAX_PLAYERS = 8;
export const MIN_ROUND_COUNT = 1;
export const MAX_ROUND_COUNT = 10;
export const DEFAULT_ROUND_COUNT = 5;
export const CODE_LENGTH = 6;
export const CODE_PATTERN = new RegExp(`^[A-Z0-9]{${CODE_LENGTH}}$`);

const CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

/** Random invitation code. A rare collision is caught by the unique index (409). */
function generateCode() {
  return Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join("");
}

// A collision on the code is the server's problem, not the client's: generate another one
const CODE_GENERATION_ATTEMPTS = 3;

const sameId = (a, b) => String(a) === String(b);

const integer = (label) => ({
  validator: Number.isInteger,
  message: `${label} must be an integer`,
});

// A round is drawn when the game starts; the spot holds the answer, so it is never exposed as is
const roundSchema = new mongoose.Schema(
  {
    spot: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Spot",
      required: [true, "Spot is required"],
      cast: "Spot must be a valid ID",
      validate: referenceTo("Spot", "Spot must reference an existing spot"),
    },
    startedAt: {
      type: Date,
      cast: "Start date must be a valid date",
    },
  },
  { _id: false },
);

const gameSchema = new mongoose.Schema(
  {
    // Set by the server, immutable, shared with friends to join the game
    code: {
      type: String,
      required: true,
      unique: true,
      immutable: true,
      default: generateCode,
      match: [CODE_PATTERN, `Code must be ${CODE_LENGTH} characters (A-Z, 0-9)`],
    },
    status: {
      type: String,
      default: "waiting",
      enum: {
        values: GAME_STATUSES,
        message: `Status must be one of: ${GAME_STATUSES.join(", ")}`,
      },
      index: true,
    },
    // Set by the server: the creator, who is also the first player
    host: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Host is required"],
      cast: "Host must be a valid ID",
      validate: referenceTo("User", "Host must reference an existing user"),
    },
    // Host included
    players: {
      type: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
          cast: "Player must be a valid ID",
          validate: referenceTo("User", "Player must reference an existing user"),
        },
      ],
      validate: [
        {
          validator: (players) => players.length <= MAX_PLAYERS,
          message: `A game has at most ${MAX_PLAYERS} players`,
        },
        {
          validator: (players) => new Set(players.map(String)).size === players.length,
          message: "Players must be unique",
        },
        {
          validator(players) {
            return !this.host || players.some((id) => sameId(id, this.host));
          },
          message: "The host must be one of the players",
        },
      ],
    },
    roundCount: {
      type: Number,
      required: [true, "Round count is required"],
      default: DEFAULT_ROUND_COUNT,
      cast: "Round count must be a number",
      min: [MIN_ROUND_COUNT, `Round count must be at least ${MIN_ROUND_COUNT}`],
      max: [MAX_ROUND_COUNT, `Round count must be at most ${MAX_ROUND_COUNT}`],
      validate: integer("Round count"),
    },
    // 0-based index into rounds
    currentRound: {
      type: Number,
      default: 0,
      cast: "Current round must be a number",
      min: [0, "Current round must be at least 0"],
      validate: integer("Current round"),
    },
    // Empty until the host starts the game
    rounds: [roundSchema],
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

// Default listing: the games of a player, newest first
gameSchema.index({ players: 1, createdAt: -1 });

gameSchema.methods.hasPlayer = function (userId) {
  return this.players.some((id) => sameId(id, userId));
};

gameSchema.methods.isHost = function (userId) {
  return sameId(this.host, userId);
};

/**
 * Creates a game, drawing a new code when the generated one is already used.
 * `fields` must not contain a code. Any other error, and a collision that
 * persists after CODE_GENERATION_ATTEMPTS attempts, is thrown as is.
 */
gameSchema.statics.createWithUniqueCode = async function (fields) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await this.create(fields);
    } catch (error) {
      const isCodeCollision = error.code === 11000 && error.keyPattern?.code;
      if (!isCodeCollision || attempt >= CODE_GENERATION_ATTEMPTS) throw error;
    }
  }
};

export default mongoose.model("Game", gameSchema);
