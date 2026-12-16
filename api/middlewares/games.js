import createError from "http-errors";
import Game from "../models/game.js";
import { loadDocument } from "./resources.js";

// Loads the game of :id into req.game (404 if unknown or invalid id)
export const loadGame = loadDocument(Game, "game", "Game not found");

// Needs loadGame and authenticate before it
export function requireGamePlayer(req, res, next) {
  if (!req.game.hasPlayer(req.currentUserId)) {
    throw createError(403, "You are not a player of this game");
  }
  next();
}

// Needs loadGame and authenticate before it
export function requireGameHost(req, res, next) {
  if (!req.game.isHost(req.currentUserId)) {
    throw createError(403, "Only the host can perform this operation");
  }
  next();
}
