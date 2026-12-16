import assert from "node:assert/strict";
import crypto from "node:crypto";
import { beforeEach, describe, it } from "node:test";
import mongoose from "mongoose";
import supertest from "supertest";
import app from "../app.js";
import Floor from "../models/floor.js";
import Spot from "../models/spot.js";
import { authHeader, createAdmin, createGame, createUpload, createUser, useTestDatabase } from "./helpers.js";

useTestDatabase();

const GAMES = "/api/v1/games";

let host;
let player;
beforeEach(async () => {
  host = await createUser();
  player = await createUser();
});

const unknownId = () => new mongoose.Types.ObjectId().toString();

// A spot is the answer of a round: it holds a secret position
async function createSecretSpot() {
  const admin = await createAdmin();
  const plan = await createUpload(admin);
  const image = await createUpload(admin, { url: "https://example.com/spot.jpg" });
  const floor = await Floor.create({ building: "Cheseaux", level: 1, letters: ["A"], name: "Level 1", plan: plan.id });
  return Spot.create({
    name: "Secret door",
    floor: floor.id,
    image: image.id,
    position: { x: 12, y: 34 },
    createdBy: admin.id,
  });
}

describe("POST /games", () => {
  it("creates the game with the caller as host and first player", async () => {
    const res = await supertest(app).post(GAMES).set(authHeader(host)).send({ roundCount: 3 }).expect(201);

    assert.equal(res.headers.location, `${GAMES}/${res.body._id}`);
    assert.equal(res.body.host, host.id);
    assert.deepEqual(res.body.players, [host.id]);
    assert.equal(res.body.status, "waiting");
    assert.equal(res.body.roundCount, 3);
    assert.equal(res.body.currentRound, 0);
    assert.match(res.body.code, /^[A-Z0-9]{6}$/);
    assert.equal(res.body.rounds, undefined);
    assert.equal(res.body.__v, undefined);
  });

  it("uses the default round count when none is given", async () => {
    const res = await supertest(app).post(GAMES).set(authHeader(host)).expect(201);

    assert.equal(res.body.roundCount, 5);
  });

  it("ignores the fields set by the server", async () => {
    const res = await supertest(app)
      .post(GAMES)
      .set(authHeader(host))
      .send({ host: player.id, players: [player.id], status: "finished", code: "AAAAAA", currentRound: 4 })
      .expect(201);

    assert.equal(res.body.host, host.id);
    assert.deepEqual(res.body.players, [host.id]);
    assert.equal(res.body.status, "waiting");
    assert.notEqual(res.body.code, "AAAAAA");
    assert.equal(res.body.currentRound, 0);
  });

  it("returns 422 when the round count is out of range", async () => {
    const res = await supertest(app).post(GAMES).set(authHeader(host)).send({ roundCount: 11 }).expect(422);

    assert.ok(res.body.errors.roundCount);
  });

  it("returns 422 when the round count is below the minimum", async () => {
    const res = await supertest(app).post(GAMES).set(authHeader(host)).send({ roundCount: 0 }).expect(422);

    assert.ok(res.body.errors.roundCount);
  });

  it("returns 422 when the round count is not an integer", async () => {
    const res = await supertest(app).post(GAMES).set(authHeader(host)).send({ roundCount: 2.5 }).expect(422);

    assert.ok(res.body.errors.roundCount);
  });

  it("returns 422 when the round count is not a number", async () => {
    const res = await supertest(app).post(GAMES).set(authHeader(host)).send({ roundCount: "many" }).expect(422);

    assert.ok(res.body.errors.roundCount);
  });

  it("draws another code when the generated one is already used", async (t) => {
    await createGame(host, { code: "AAAAAA" });
    const headers = authHeader(player);
    // Six draws of 0 give "AAAAAA" (taken), the following draws of 1 give "BBBBBB"
    let draws = 0;
    t.mock.method(crypto, "randomInt", () => (draws++ < 6 ? 0 : 1));

    const res = await supertest(app).post(GAMES).set(headers).expect(201);

    assert.equal(res.body.code, "BBBBBB");
  });

  it("returns 409 when no free code is found after several attempts", async (t) => {
    await createGame(host, { code: "AAAAAA" });
    const headers = authHeader(player);
    t.mock.method(crypto, "randomInt", () => 0);

    await supertest(app).post(GAMES).set(headers).expect(409);
  });

  it("returns 401 without a token", async () => {
    await supertest(app).post(GAMES).expect(401);
  });
});

describe("GET /games", () => {
  it("returns only the games of the caller, with pagination headers", async () => {
    const mine = await createGame(host);
    await createGame(player);

    const res = await supertest(app).get(GAMES).set(authHeader(host)).expect(200);

    assert.deepEqual(
      res.body.map((game) => game._id),
      [mine.id],
    );
    assert.equal(res.body[0].rounds, undefined);
    assert.equal(res.headers["pagination-page"], "1");
    assert.equal(res.headers["pagination-page-size"], "20");
    assert.equal(res.headers["pagination-total"], "1");
  });

  it("includes the games joined as a simple player", async () => {
    const joined = await createGame(host, { players: [host.id, player.id] });

    const res = await supertest(app).get(GAMES).set(authHeader(player)).expect(200);

    assert.deepEqual(
      res.body.map((game) => game._id),
      [joined.id],
    );
  });

  it("paginates, newest first", async () => {
    const oldest = await createGame(host);
    await createGame(host);

    const res = await supertest(app).get(`${GAMES}?page=2&pageSize=1`).set(authHeader(host)).expect(200);

    assert.deepEqual(
      res.body.map((game) => game._id),
      [oldest.id],
    );
    assert.equal(res.headers["pagination-total"], "2");
  });

  it("filters by status", async () => {
    await createGame(host);
    const playing = await createGame(host, { status: "playing" });

    const res = await supertest(app).get(`${GAMES}?status=playing`).set(authHeader(host)).expect(200);

    assert.deepEqual(
      res.body.map((game) => game._id),
      [playing.id],
    );
  });

  it("finds a game by its code even when the caller is not a player", async () => {
    const invited = await createGame(player);
    await createGame(player);

    const res = await supertest(app).get(`${GAMES}?code=${invited.code}`).set(authHeader(host)).expect(200);

    assert.deepEqual(
      res.body.map((game) => game._id),
      [invited.id],
    );
  });

  it("accepts a code in lowercase", async () => {
    const invited = await createGame(player);

    const res = await supertest(app).get(`${GAMES}?code=${invited.code.toLowerCase()}`).set(authHeader(host)).expect(200);

    assert.equal(res.body.length, 1);
  });

  it("returns an empty list for an unknown code", async () => {
    const res = await supertest(app).get(`${GAMES}?code=ZZZZZZ`).set(authHeader(host)).expect(200);

    assert.deepEqual(res.body, []);
  });

  it("returns 400 for an unknown status", async () => {
    await supertest(app).get(`${GAMES}?status=archived`).set(authHeader(host)).expect(400);
  });

  it("returns 400 for a malformed code", async () => {
    await supertest(app).get(`${GAMES}?code=abc`).set(authHeader(host)).expect(400);
  });

  it("returns 400 when a filter is repeated", async () => {
    await supertest(app).get(`${GAMES}?code=ABC123&code=DEF456`).set(authHeader(host)).expect(400);
  });

  it("returns 400 for an invalid page", async () => {
    await supertest(app).get(`${GAMES}?page=0`).set(authHeader(host)).expect(400);
  });

  it("returns 401 without a token", async () => {
    await supertest(app).get(GAMES).expect(401);
  });
});

describe("GET /games/:id", () => {
  it("returns the game to one of its players", async () => {
    const game = await createGame(host, { players: [host.id, player.id] });

    const res = await supertest(app).get(`${GAMES}/${game.id}`).set(authHeader(player)).expect(200);

    assert.equal(res.body._id, game.id);
    assert.equal(res.body.code, game.code);
    assert.equal(res.body.currentSpot, null);
    assert.equal(res.body.rounds, undefined);
  });

  it("returns the username of each player, and nothing else about them", async () => {
    const game = await createGame(host, { players: [host.id, player.id] });

    const res = await supertest(app).get(`${GAMES}/${game.id}`).set(authHeader(host)).expect(200);

    assert.deepEqual(res.body.players, [
      { _id: host.id, username: host.username },
      { _id: player.id, username: player.username },
    ]);
  });
  
  it("returns only the picture of the current spot, never its position", async () => {
    const spot = await createSecretSpot();
    const game = await createGame(host, {
      status: "playing",
      rounds: [{ spot: spot.id, startedAt: new Date() }],
    });

    const res = await supertest(app).get(`${GAMES}/${game.id}`).set(authHeader(host)).expect(200);

    assert.equal(res.body.currentSpot.image.url, "https://example.com/spot.jpg");
    assert.equal(res.body.rounds, undefined);
    const json = JSON.stringify(res.body);
    assert.ok(!json.includes("position"));
    assert.ok(!json.includes("Secret door"));
  });

  it("returns 403 when the caller is not a player", async () => {
    const game = await createGame(host);

    await supertest(app).get(`${GAMES}/${game.id}`).set(authHeader(player)).expect(403);
  });

  it("returns 404 for an unknown game", async () => {
    await supertest(app).get(`${GAMES}/${unknownId()}`).set(authHeader(host)).expect(404);
  });

  it("returns 404 for an invalid id", async () => {
    await supertest(app).get(`${GAMES}/not-an-id`).set(authHeader(host)).expect(404);
  });

  it("returns 401 without a token", async () => {
    const game = await createGame(host);

    await supertest(app).get(`${GAMES}/${game.id}`).expect(401);
  });
});
