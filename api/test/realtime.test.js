// WebSocket server (wsmini), started on a real HTTP server as in bin/start.js
// and reached with the wsmini client the web app uses.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { WSClient } from "wsmini/client";
import app from "../app.js";
import supertest from "supertest";
import { gameChannel, openActiveGameChannels, openGameChannel } from "../realtime/games.js";
import { publish, REALTIME_PATH, startRealtime, stopRealtime } from "../realtime/index.js";
import { authHeader, createGame, createSpots, createUser, tokenFor, useTestDatabase } from "./helpers.js";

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

/**
 * Subscribes to the channel and waits for the confirmation. `nextMessage` is
 * a promise of the next message published on it (wrapped, so that awaiting the
 * subscription does not also wait for the message).
 */
async function subscribeForNextMessage(client, channel) {
  let resolveMessage;
  const received = new Promise((resolve) => {
    resolveMessage = resolve;
  });
  await client.sub(channel, resolveMessage);
  return { nextMessage: received };
}

describe("Game channels", () => {
  it("lets the host subscribe to a game right after creating it", async (t) => {
    const host = await createUser();
    const res = await supertest(app).post("/api/v1/games").set(authHeader(host)).expect(201);
    const client = await connect(t, tokenFor(host));

    assert.equal(await client.sub(gameChannel(res.body._id), () => {}), "Subscribed");
  });

  it("refuses a client that is not a player of the game", async (t) => {
    const host = await createUser();
    const outsider = await createUser();
    const game = await createGame(host);
    openGameChannel(game);
    const client = await connect(t, tokenFor(outsider));

    await assert.rejects(client.sub(gameChannel(game.id), () => {}), /Subscription denied/);
  });

  it("does not let players publish on the channel", async (t) => {
    const host = await createUser();
    const game = await createGame(host);
    openGameChannel(game);
    const client = await connect(t, tokenFor(host));
    await client.sub(gameChannel(game.id), () => {});

    await assert.rejects(client.pub(gameChannel(game.id), { type: "game.started" }));
  });

  it("sends game.started to the players, without the spot positions", async (t) => {
    const host = await createUser();
    const player = await createUser();
    await createSpots(2);
    const game = await createGame(host, { players: [host.id, player.id], roundCount: 2 });
    openGameChannel(game);
    const client = await connect(t, tokenFor(player));
    const { nextMessage } = await subscribeForNextMessage(client, gameChannel(game.id));

    await supertest(app)
      .patch(`/api/v1/games/${game.id}`)
      .set(authHeader(host))
      .send({ status: "playing" })
      .expect(200);

    const message = await nextMessage;
    assert.equal(message.type, "game.started");
    assert.equal(message.gameId, game.id);
    assert.equal(message.game.status, "playing");
    assert.ok(message.game.currentSpot.image.url);
    assert.ok(!JSON.stringify(message).includes("position"));
  });

  it("sends player.joined to the players and lets the new player subscribe", async (t) => {
    const host = await createUser();
    const newcomer = await createUser();
    const game = await createGame(host);
    openGameChannel(game);
    const hostClient = await connect(t, tokenFor(host));
    const { nextMessage } = await subscribeForNextMessage(hostClient, gameChannel(game.id));

    await supertest(app)
      .post(`/api/v1/games/${game.id}/players`)
      .set(authHeader(newcomer))
      .send({ code: game.code })
      .expect(201);

    assert.deepEqual(await nextMessage, { type: "player.joined", gameId: game.id, playerId: newcomer.id });
    const newcomerClient = await connect(t, tokenFor(newcomer));
    assert.equal(await newcomerClient.sub(gameChannel(game.id), () => {}), "Subscribed");
  });

  it("sends player.left to the players and no longer lets the removed player subscribe", async (t) => {
    const host = await createUser();
    const player = await createUser();
    const game = await createGame(host, { players: [host.id, player.id] });
    openGameChannel(game);
    const hostClient = await connect(t, tokenFor(host));
    const { nextMessage } = await subscribeForNextMessage(hostClient, gameChannel(game.id));

    await supertest(app)
      .delete(`/api/v1/games/${game.id}/players/${player.id}`)
      .set(authHeader(host))
      .expect(204);

    assert.deepEqual(await nextMessage, { type: "player.left", gameId: game.id, playerId: player.id });
    const removedClient = await connect(t, tokenFor(player));
    await assert.rejects(removedClient.sub(gameChannel(game.id), () => {}), /Subscription denied/);
  });

  it("sends game.deleted to the players, then closes the channel", async (t) => {
    const host = await createUser();
    const player = await createUser();
    const game = await createGame(host, { players: [host.id, player.id] });
    openGameChannel(game);
    const client = await connect(t, tokenFor(player));
    const { nextMessage } = await subscribeForNextMessage(client, gameChannel(game.id));

    await supertest(app).delete(`/api/v1/games/${game.id}`).set(authHeader(host)).expect(204);

    assert.deepEqual(await nextMessage, { type: "game.deleted", gameId: game.id });
    assert.equal(publish(gameChannel(game.id), { type: "test" }), false);
  });

  it("reopens the channels of waiting and playing games after a restart", async () => {
    const host = await createUser();
    const [spot] = await createSpots(1);
    const waiting = await createGame(host);
    const playing = await createGame(host, { status: "playing", roundCount: 1, rounds: [{ spot: spot.id }] });
    const finished = await createGame(host, { status: "finished" });

    assert.equal(await openActiveGameChannels(), 2);

    assert.equal(publish(gameChannel(waiting.id), { type: "test" }), true);
    assert.equal(publish(gameChannel(playing.id), { type: "test" }), true);
    assert.equal(publish(gameChannel(finished.id), { type: "test" }), false);
  });
});
