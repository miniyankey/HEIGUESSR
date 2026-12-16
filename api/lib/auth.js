// Authentication helpers shared by the REST API (middlewares/auth.js) and the
// WebSocket server (realtime/). They only deal with tokens and users, never
// with req/res, so any transport can use them.
import jwt from "jsonwebtoken";
import { jwtSecret } from "../config.js";
import User from "../models/user.js";

const TOKEN_LIFETIME = "7d";

/** Signs a JWT whose subject is the user's ID. */
export function createToken(userId) {
  return jwt.sign({ sub: String(userId) }, jwtSecret, {
    expiresIn: TOKEN_LIFETIME,
  });
}

/**
 * Returns the token of an `Authorization: Bearer <token>` header value,
 * or null when the value is missing or has another format.
 */
export function readBearerToken(authorization) {
  const match = authorization?.match(/^Bearer (.+)$/i);
  return match ? match[1] : null;
}

/**
 * Returns the user ID of a valid token, or null when the token is missing,
 * invalid or expired.
 */
export function verifyToken(token) {
  if (typeof token !== "string" || token === "") {
    return null;
  }
  try {
    return jwt.verify(token, jwtSecret, { algorithms: ["HS256"] }).sub ?? null;
  } catch {
    return null;
  }
}

/**
 * Returns the user of a token, or null when the token is not valid or the
 * account no longer exists. The user is read from the database, so a role
 * change or a deletion takes effect immediately.
 */
export async function findUserByToken(token) {
  const userId = verifyToken(token);
  return userId ? User.findById(userId) : null;
}
