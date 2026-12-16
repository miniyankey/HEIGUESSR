import express from "express";
import createError from "http-errors";
import mongoose from "mongoose";
import { presentGame, withoutRounds } from "../lib/game-view.js";
import { authenticate } from "../middlewares/auth.js";
import { loadGame, requireGameHost, requireGamePlayer } from "../middlewares/games.js";
import { paginate, setPaginationHeaders } from "../middlewares/pagination.js";
import { optionalQueryString, pickFields } from "../middlewares/resources.js";
import Game, { CODE_LENGTH, CODE_PATTERN, GAME_STATUSES } from "../models/game.js";
import Spot from "../models/spot.js";
import { closeGameChannel, openGameChannel, publishGameEvent } from "../realtime/games.js";

const router = express.Router();
router.use(authenticate);

// Fields a client may set; host, players, code and status come from the server
const EDITABLE_FIELDS = ["roundCount"];

// Default scope: the games of the caller. A search by code looks at every game,
// so that a player can find the game they were invited to.
function buildListFilter(req) {
  const status = optionalQueryString(req, "status");
  const code = optionalQueryString(req, "code")?.toUpperCase();

  if (status && !GAME_STATUSES.includes(status)) {
    throw createError(400, `status must be one of: ${GAME_STATUSES.join(", ")}`);
  }
  if (code && !CODE_PATTERN.test(code)) {
    throw createError(400, `code must be ${CODE_LENGTH} characters (A-Z, 0-9)`);
  }

  const filter = code ? { code } : { players: req.currentUserId };
  if (status) filter.status = status;
  return filter;
}

// Paginated, newest first. Optional filters: ?status=waiting, ?code=ABC123
router.get("/", paginate, async (req, res) => {
  const filter = buildListFilter(req);
  const { skip, pageSize } = req.pagination;
  const [games, total] = await Promise.all([
    Game.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(pageSize),
    Game.countDocuments(filter),
  ]);
  setPaginationHeaders(res, req.pagination, total);
  res.send(games.map(withoutRounds));
});

router.post("/", async (req, res) => {
  const game = await Game.create({
    ...pickFields(req.body ?? {}, EDITABLE_FIELDS),
    host: req.currentUserId,
    players: [req.currentUserId],
  });
  // The host can follow the lobby in real time right away
  openGameChannel(game);
  res.status(201).location(`${req.baseUrl}/${game.id}`).send(withoutRounds(game));
});

router.get("/:id", loadGame, requireGamePlayer, async (req, res) => {
  res.send(await presentGame(req.game));
});

// Same response shape as a Mongoose validation error (422 { message, errors })
function invalidField(path, message) {
  const error = new mongoose.Error.ValidationError();
  error.addError(path, new mongoose.Error.ValidatorError({ path, message }));
  return error;
}

// $sample may return the same spot twice on large collections: sample again
// until there are `count` distinct spots, in the drawn order.
const MAX_DRAWS = 5;
async function drawDistinctSpots(count) {
  const drawn = new Set();
  for (let draw = 0; draw < MAX_DRAWS && drawn.size < count; draw += 1) {
    const sample = await Spot.aggregate([{ $sample: { size: count } }, { $project: { _id: 1 } }]);
    for (const { _id } of sample) {
      if (drawn.size < count) drawn.add(String(_id));
    }
  }
  if (drawn.size < count) {
    throw new Error(`Could not draw ${count} distinct spots`);
  }
  return [...drawn];
}

// Starts the game (waiting -> playing): the host only. Other status changes
// (next round, end of the game) are made by the server, never by a client.
router.patch("/:id", loadGame, requireGameHost, async (req, res) => {
  const { status } = pickFields(req.body, ["status"]);
  if (status !== "playing") {
    throw invalidField("status", "Status can only be set to playing (start the game)");
  }
  if (req.game.status !== "waiting") {
    throw createError(409, "The game has already started");
  }

  const { roundCount } = req.game;
  const spotCount = await Spot.countDocuments();
  if (spotCount < roundCount) {
    throw createError(409, `Not enough spots for ${roundCount} rounds (${spotCount} available)`);
  }

  const spots = await drawDistinctSpots(roundCount);
  const rounds = spots.map((spot, index) => ({ spot, startedAt: index === 0 ? new Date() : undefined }));

  // Only a game still waiting is started: two simultaneous requests cannot both start it
  const game = await Game.findOneAndUpdate(
    { _id: req.game._id, status: "waiting" },
    { $set: { status: "playing", currentRound: 0, rounds } },
    { returnDocument: "after" },
  );
  if (!game) {
    throw createError(409, "The game has already started");
  }

  const view = await presentGame(game);
  publishGameEvent(game, "game.started", { game: view });
  res.send(view);
});

// Deletes a game that has not started yet: the host only
router.delete("/:id", loadGame, requireGameHost, async (req, res) => {
  const { deletedCount } = await Game.deleteOne({ _id: req.game._id, status: "waiting" });
  if (deletedCount === 0) {
    throw createError(409, "Only a game that has not started can be deleted");
  }

  publishGameEvent(req.game, "game.deleted");
  closeGameChannel(req.game.id);
  res.sendStatus(204);
});

export default router;
