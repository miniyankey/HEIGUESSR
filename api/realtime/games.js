// One pub/sub channel per game: its players receive the events published by
// the REST routes, after each write in the database (the REST API stays the
// source of truth, clients cannot publish).
import Game from "../models/game.js";
import { getRealtimeServer, publish } from "./index.js";

// wsmini's hookSub is synchronous: it cannot read the database, so the players
// allowed on each channel are kept here and refreshed by the routes.
const playersByGame = new Map();

/** Name of the channel of a game, e.g. "game-665f1c2e9b1d8a0012a4c3d1". */
export function gameChannel(gameId) {
  return `game-${gameId}`;
}

/**
 * Creates the channel of a game if needed, and sets who may subscribe to it:
 * its players only. Call it whenever the players change. Does nothing when the
 * WebSocket server is not started.
 */
export function openGameChannel(game) {
  const server = getRealtimeServer();
  if (!server) return;

  const gameId = String(game._id);
  playersByGame.set(gameId, new Set(game.players.map(String)));
  server.addChannel(gameChannel(gameId), {
    usersCanPub: false,
    hookSub: (client) => playersByGame.get(gameId)?.has(client.userId) ?? false,
  });
}

/** Removes the channel of a deleted game (its subscribers are dropped). */
export function closeGameChannel(gameId) {
  playersByGame.delete(String(gameId));
  getRealtimeServer()?.removeChannel(gameChannel(gameId));
}

/**
 * Sends `{ type, gameId, ...data }` to the players subscribed to the game.
 * Never put the answer of a round (spot position) in `data`.
 */
export function publishGameEvent(game, type, data = {}) {
  openGameChannel(game);
  const gameId = String(game._id);
  return publish(gameChannel(gameId), { type, gameId, ...data });
}

/**
 * Opens the channels of the games still waiting or playing, so their players
 * can subscribe again after a restart of the server.
 */
export async function openActiveGameChannels() {
  const games = await Game.find({ status: { $in: ["waiting", "playing"] } }).select("players");
  for (const game of games) {
    openGameChannel(game);
  }
  return games.length;
}
