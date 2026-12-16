import createError from "http-errors";
import { readBearerToken, verifyToken } from "../lib/auth.js";
import User from "../models/user.js";

/**
 * Checks the bearer token and puts the user's ID in req.currentUserId
 * (401 otherwise). The token logic lives in lib/auth.js, shared with the
 * WebSocket server.
 */
export function authenticate(req, res, next) {
  const token = readBearerToken(req.get("Authorization"));
  if (!token) {
    return unauthorized(res, "A bearer token is required");
  }
  const userId = verifyToken(token);
  if (!userId) {
    return unauthorized(res, "Your token is invalid or has expired");
  }
  req.currentUserId = userId;
  next();
}

/**
 * Loads the authenticated user into req.currentUser (after authenticate).
 * A valid token of a deleted user gives 401.
 */
export async function loadCurrentUser(req, res, next) {
  const user = await User.findById(req.currentUserId);
  if (!user) {
    return unauthorized(res, "Your account no longer exists");
  }
  req.currentUser = user;
  next();
}

/** True when the user may perform admin operations. */
export function isAdmin(user) {
  return user?.role === "admin";
}

/**
 * Only lets admins through (403 otherwise). The role is read from the
 * database, not from the token, so removing a role takes effect immediately.
 */
export function requireAdmin(req, res, next) {
  if (!isAdmin(req.currentUser)) {
    throw createError(403, "Only admins can perform this operation");
  }
  next();
}

/** Middleware chain for admin-only routes. */
export const authenticateAdmin = [authenticate, loadCurrentUser, requireAdmin];

function unauthorized(res, message) {
  // A 401 response must tell the client how to authenticate.
  res.status(401).set("WWW-Authenticate", "Bearer").send({ message });
}
