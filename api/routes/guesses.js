import express from "express";
import createError from "http-errors";
import { scoreGuess } from "../lib/score.js";
import { authenticate } from "../middlewares/auth.js";
import { loadGame, requireGamePlayer } from "../middlewares/games.js";
import { pickFields } from "../middlewares/resources.js";
import Guess from "../models/guess.js";
import Spot from "../models/spot.js";
import { publishGameEvent } from "../realtime/games.js";

// Mounted on /games/:id/guesses: mergeParams gives access to the game's :id
const router = express.Router({ mergeParams: true });
router.use(authenticate, loadGame, requireGamePlayer);

// Fields a client may set; game, player, round, distance and score come from the server
const EDITABLE_FIELDS = ["floor", "position"];

// Answers the current round of the game: one guess per player and per round
router.post("/", async (req, res) => {
  const { game } = req;
  if (game.status !== "playing") {
    throw createError(409, "The game is not in progress");
  }

  const guess = new Guess({
    ...pickFields(req.body ?? {}, EDITABLE_FIELDS),
    game: game.id,
    player: req.currentUserId,
    round: game.currentRound,
    score: 0,
  });
  // Validate the floor and the position before using them to compute the score (422)
  await guess.validate();

  const spot = await Spot.findById(game.rounds[game.currentRound].spot).select("floor position");
  if (!spot) {
    // An admin deleted the spot after the game started
    throw createError(409, "The spot of this round no longer exists");
  }
  Object.assign(
    guess,
    scoreGuess({
      guessFloor: guess.floor,
      guessPosition: guess.position,
      spotFloor: spot.floor,
      spotPosition: spot.position,
    }),
  );
  // A second guess for the same round breaks the unique index: 409 with a
  // clearer message than the generic "game and round and player already in use"
  try {
    await guess.save();
  } catch (err) {
    if (err.code === 11000) {
      throw createError(409, "You already answered this round");
    }
    throw err;
  }

  // The other players only learn that this player has answered, not where
  publishGameEvent(game, "guess.submitted", {
    playerId: req.currentUserId,
    round: game.currentRound,
  });
  res.status(201).location(`${req.baseUrl}/${guess.id}`).send(guess);
});

export default router;
