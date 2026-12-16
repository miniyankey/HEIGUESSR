import express from "express";
import createError from "http-errors";
import { presentGame, withoutRounds } from "../lib/game-view.js";
import { authenticate } from "../middlewares/auth.js";
import { loadGame, requireGamePlayer } from "../middlewares/games.js";
import { paginate, setPaginationHeaders } from "../middlewares/pagination.js";
import { optionalQueryString, pickFields } from "../middlewares/resources.js";
import Game, { CODE_LENGTH, CODE_PATTERN, GAME_STATUSES } from "../models/game.js";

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
  const game = await Game.createWithUniqueCode({
    ...pickFields(req.body ?? {}, EDITABLE_FIELDS),
    host: req.currentUserId,
    players: [req.currentUserId],
  });
  res.status(201).location(`${req.baseUrl}/${game.id}`).send(withoutRounds(game));
});

router.get("/:id", loadGame, requireGamePlayer, async (req, res) => {
  res.send(await presentGame(req.game));
});

export default router;
