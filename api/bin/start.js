import mongoose from "mongoose";
import app from "../app.js";
import { databaseUrl, port } from "../config.js";
import { openActiveGameChannels } from "../realtime/games.js";
import { REALTIME_PATH, startRealtime } from "../realtime/index.js";

// The database connection lives here (not in app.js) so tests can connect
// the app to their own in-memory database.
await mongoose.connect(databaseUrl);

// One HTTP server for the REST API, the web client and the WebSocket.
const server = app.listen(port, function (error) {
  if (error) {
    throw error;
  }

  console.log(`Listening on http://localhost:${port}`);
  console.log(`WebSocket on ws://localhost:${port}${REALTIME_PATH}`);
});

startRealtime(server);
// After a restart, players of running games can subscribe to them again.
await openActiveGameChannels();
