// Real-time server (wsmini). It shares the HTTP server of Express, so the API
// and the WebSocket use the same port: on Render as well as behind the Vite proxy.
import { WSServerPubSub } from "wsmini";
import { corsOrigins } from "../config.js";
import { findUserByToken } from "../lib/auth.js";

/** URL path of the WebSocket, under the API prefix so the Vite proxy forwards it. */
export const REALTIME_PATH = "/api/v1/ws";

let wsServer = null;

/**
 * Checks the JWT sent by the client with `wsClient.connect(token)`. Returns
 * the metadata kept for the connection, or false to refuse it (no token,
 * invalid or expired token, deleted account).
 */
export async function authenticateClient(token) {
  const user = await findUserByToken(token);
  if (!user) {
    return false;
  }
  return { userId: user.id, username: user.username };
}

/**
 * Starts the WebSocket server on an existing HTTP server (the one returned by
 * app.listen). Options are only meant for tests.
 */
export function startRealtime(httpServer, { origins = corsOrigins, logLevel = "info" } = {}) {
  wsServer = new WSServerPubSub({
    origins,
    logLevel,
    authCallback: authenticateClient,
  });

  // Lets a client check its connection and who the server thinks it is.
  wsServer.addRpc("whoami", (data, metadata) => ({
    userId: metadata.userId,
    username: metadata.username,
  }));

  wsServer.start({ server: httpServer, path: REALTIME_PATH });
  return wsServer;
}

/** The running WebSocket server, or null when it is not started (tests of the REST routes). */
export function getRealtimeServer() {
  return wsServer;
}

/** Closes every connection and stops the WebSocket server. */
export function stopRealtime() {
  wsServer?.close();
  wsServer = null;
}

/**
 * Sends a message to the clients subscribed to a channel. Does nothing when
 * the server is not started (tests of the REST routes).
 */
export function publish(channel, message) {
  return wsServer?.pub(channel, message) ?? false;
}
