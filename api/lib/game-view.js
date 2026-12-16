import Spot from "../models/spot.js";

/**
 * What a client may see of a game. `rounds` is never sent: it lists every spot
 * of the game, and a spot holds the answer (its position).
 */
export function withoutRounds(game) {
  const { rounds, ...visible } = game.toJSON();
  return visible;
}

/** A game plus the picture of the current round, for the players of that game. */
export async function presentGame(game) {
  return { ...withoutRounds(game), currentSpot: await findCurrentSpot(game) };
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
