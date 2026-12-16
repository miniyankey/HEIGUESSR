import Spot from "../models/spot.js";
import User from "../models/user.js";

/**
 * What a client may see of a game. `rounds` is never sent: it lists every spot
 * of the game, and a spot holds the answer (its position).
 */
export function withoutRounds(game) {
  const { rounds, ...visible } = game.toJSON();
  return visible;
}

/**
 * A game for the players of that game: the usernames of the players (for the
 * waiting room) and the picture of the current round.
 */
export async function presentGame(game) {
  const [players, currentSpot] = await Promise.all([findPlayers(game), findCurrentSpot(game)]);
  return { ...withoutRounds(game), players, currentSpot };
}

// Players in join order. Only the username of each: no email, nothing private.
async function findPlayers(game) {
  const users = await User.find({ _id: { $in: game.players } })
    .select("username")
    .lean();
  const usernames = new Map(users.map(({ _id, username }) => [String(_id), username]));
  return game.players.map((id) => ({ _id: id, username: usernames.get(String(id)) }));
}

// Explicit whitelist (image only): no position, no name, nothing else of the spot
async function findCurrentSpot(game) {
  const round = game.status === "playing" ? game.rounds[game.currentRound] : undefined;
  if (!round) return null;

  const spot = await Spot.findById(round.spot).select("image").populate("image", "url width height");
  if (!spot?.image) return null;

  const { url, width, height } = spot.image;
  return { image: { url, width, height } };
}