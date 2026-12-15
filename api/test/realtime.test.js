// WebSocket server (wsmini), started on a real HTTP server as in bin/start.js
// and reached with the wsmini client the web app uses.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { WSClient } from "wsmini/client";
import app from "../app.js";
import { publish, REALTIME_PATH, startRealtime, stopRealtime } from "../realtime/index.js";
import { createUser, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

let httpServer;
let wsUrl;

before(async () => {
  httpServer = await new Promise((resolve) => {
    const server = app.listen(0, () => resolve(server));
  });
  // Node's WebSocket sends no Origin header, so every origin is accepted here.
  startRealtime(httpServer, { origins: "*", logLevel: "none" });
  wsUrl = `ws://localhost:${httpServer.address().port}${REALTIME_PATH}`;
});

after(async () => {
  stopRealtime();
  await new Promise((resolve) => httpServer.close(resolve));
});

/** Connects a wsmini client and closes it at the end of the test. */
async function connect(t, token) {
  const client = new WSClient(wsUrl, 2000);
  t.after(() => client.close());
  await client.connect(token);
  return client;
}

describe("WebSocket authentication", () => {
  it("accepts a client with a valid token and knows who it is", async (t) => {
    const user = await createUser();

    const client = await connect(t, tokenFor(user));

    assert.deepEqual(await client.rpc("whoami"), {
      userId: user.id,
      username: user.username,
    });
  });

  it("refuses a client without token", async (t) => {
    await assert.rejects(connect(t), /WS auth failed/);
  });

  it("refuses an invalid token", async (t) => {
    await assert.rejects(connect(t, "not-a-token"), /WS auth failed/);
  });

  it("refuses the token of a deleted account", async (t) => {
    const user = await createUser();
    const token = tokenFor(user);
    await user.deleteOne();

    await assert.rejects(connect(t, token), /WS auth failed/);
  });
});

describe("publish", () => {
  it("returns false for a channel that does not exist", () => {
    assert.equal(publish("unknown-channel", { type: "test" }), false);
  });
});
