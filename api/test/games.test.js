import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import mongoose from "mongoose";
import supertest from "supertest";
import app from "../app.js";
import Floor from "../models/floor.js";
import Spot from "../models/spot.js";
import Game, { MAX_PLAYERS } from "../models/game.js";
import {
  authHeader,
  createAdmin,
  createGame,
  createSpots,
  createUpload,
  createUser,
  useTestDatabase,
} from "./helpers.js";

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

  it("returns 422 when the round count is not an integer", async () => {
    const res = await supertest(app).post(GAMES).set(authHeader(host)).send({ roundCount: 2.5 }).expect(422);

    assert.ok(res.body.errors.roundCount);
  });

  it("returns 422 when the round count is not a number", async () => {
    const res = await supertest(app).post(GAMES).set(authHeader(host)).send({ roundCount: "many" }).expect(422);

    assert.ok(res.body.errors.roundCount);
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

describe("PATCH /games/:id (start)", () => {
  it("starts the game with roundCount distinct spots drawn at random", async () => {
    const spots = await createSpots(5);
    const game = await createGame(host, { players: [host.id, player.id], roundCount: 3 });

    const res = await supertest(app)
      .patch(`${GAMES}/${game.id}`)
      .set(authHeader(host))
      .send({ status: "playing" })
      .expect(200)
      .expect("Content-Type", /json/);

    assert.equal(res.body._id, game.id);
    assert.equal(res.body.status, "playing");
    assert.equal(res.body.currentRound, 0);
    assert.equal(res.body.rounds, undefined);
    assert.match(res.body.currentSpot.image.url, /^https:\/\//);

    const saved = await Game.findById(game.id);
    assert.equal(saved.status, "playing");
    assert.equal(saved.rounds.length, 3);
    const drawn = saved.rounds.map((round) => String(round.spot));
    assert.equal(new Set(drawn).size, 3);
    const existing = spots.map((spot) => spot.id);
    assert.ok(drawn.every((id) => existing.includes(id)));
    assert.ok(saved.rounds[0].startedAt instanceof Date);
    assert.equal(saved.rounds[1].startedAt, undefined);
  });

  it("uses every spot when there are exactly roundCount spots", async () => {
    const spots = await createSpots(2);
    const game = await createGame(host, { roundCount: 2 });

    await supertest(app).patch(`${GAMES}/${game.id}`).set(authHeader(host)).send({ status: "playing" }).expect(200);

    const saved = await Game.findById(game.id);
    const drawn = saved.rounds.map((round) => String(round.spot)).sort();
    assert.deepEqual(drawn, spots.map((spot) => spot.id).sort());
  });

  it("never sends the position of the spots", async () => {
    await createSpots(3);
    const game = await createGame(host, { roundCount: 3 });

    const res = await supertest(app)
      .patch(`${GAMES}/${game.id}`)
      .set(authHeader(host))
      .send({ status: "playing" })
      .expect(200);

    const json = JSON.stringify(res.body);
    assert.ok(!json.includes("position"));
    assert.ok(!json.includes("Spot 1"));
  });

  it("ignores the other fields of the body", async () => {
    await createSpots(2);
    const game = await createGame(host, { roundCount: 2, players: [host.id, player.id] });

    const res = await supertest(app)
      .patch(`${GAMES}/${game.id}`)
      .set(authHeader(host))
      .send({ status: "playing", roundCount: 1, currentRound: 1, host: player.id, code: "AAAAAA" })
      .expect(200);

    assert.equal(res.body.roundCount, 2);
    assert.equal(res.body.currentRound, 0);
    assert.equal(res.body.host, host.id);
    assert.equal(res.body.code, game.code);
  });

  it("returns 403 when the caller is a player but not the host", async () => {
    await createSpots(2);
    const game = await createGame(host, { roundCount: 2, players: [host.id, player.id] });

    const res = await supertest(app)
      .patch(`${GAMES}/${game.id}`)
      .set(authHeader(player))
      .send({ status: "playing" })
      .expect(403);

    assert.equal(res.body.message, "Only the host can perform this operation");
    assert.equal((await Game.findById(game.id)).status, "waiting");
  });

  it("returns 403 when the caller is not in the game", async () => {
    const game = await createGame(host);

    await supertest(app).patch(`${GAMES}/${game.id}`).set(authHeader(player)).send({ status: "playing" }).expect(403);
  });

  it("returns 409 when the game has already started", async () => {
    const [spot] = await createSpots(1);
    const game = await createGame(host, { roundCount: 1, status: "playing", rounds: [{ spot: spot.id }] });

    const res = await supertest(app)
      .patch(`${GAMES}/${game.id}`)
      .set(authHeader(host))
      .send({ status: "playing" })
      .expect(409);

    assert.equal(res.body.message, "The game has already started");
  });

  it("returns 409 when the game is finished", async () => {
    await createSpots(1);
    const game = await createGame(host, { roundCount: 1, status: "finished" });

    await supertest(app).patch(`${GAMES}/${game.id}`).set(authHeader(host)).send({ status: "playing" }).expect(409);
  });

  it("returns 409 when there are fewer spots than rounds", async () => {
    await createSpots(2);
    const game = await createGame(host, { roundCount: 3 });

    const res = await supertest(app)
      .patch(`${GAMES}/${game.id}`)
      .set(authHeader(host))
      .send({ status: "playing" })
      .expect(409);

    assert.equal(res.body.message, "Not enough spots for 3 rounds (2 available)");
    const saved = await Game.findById(game.id);
    assert.equal(saved.status, "waiting");
    assert.equal(saved.rounds.length, 0);
  });

  for (const status of [undefined, "waiting", "finished", "started"]) {
    it(`returns 422 when status is ${status ?? "missing"}`, async () => {
      await createSpots(1);
      const game = await createGame(host, { roundCount: 1 });

      const res = await supertest(app)
        .patch(`${GAMES}/${game.id}`)
        .set(authHeader(host))
        .send(status === undefined ? {} : { status })
        .expect(422);

      assert.equal(res.body.message, "Validation failed");
      assert.equal(res.body.errors.status, "Status can only be set to playing (start the game)");
      assert.equal((await Game.findById(game.id)).status, "waiting");
    });
  }

  it("returns 404 for an unknown game", async () => {
    await supertest(app).patch(`${GAMES}/${unknownId()}`).set(authHeader(host)).send({ status: "playing" }).expect(404);
  });

  it("returns 404 for an invalid id", async () => {
    await supertest(app).patch(`${GAMES}/not-an-id`).set(authHeader(host)).send({ status: "playing" }).expect(404);
  });

  it("returns 401 without a token", async () => {
    const game = await createGame(host);

    await supertest(app).patch(`${GAMES}/${game.id}`).send({ status: "playing" }).expect(401);
  });
});

describe("DELETE /games/:id", () => {
  it("deletes a waiting game of the host", async () => {
    const game = await createGame(host, { players: [host.id, player.id] });
    const other = await createGame(player);

    const res = await supertest(app).delete(`${GAMES}/${game.id}`).set(authHeader(host)).expect(204);

    assert.equal(res.text, "");
    assert.equal(await Game.findById(game.id), null);
    assert.ok(await Game.findById(other.id));
  });

  it("returns 403 when the caller is a player but not the host", async () => {
    const game = await createGame(host, { players: [host.id, player.id] });

    const res = await supertest(app).delete(`${GAMES}/${game.id}`).set(authHeader(player)).expect(403);

    assert.equal(res.body.message, "Only the host can perform this operation");
    assert.ok(await Game.findById(game.id));
  });

  it("returns 403 when the caller is not in the game", async () => {
    const game = await createGame(host);

    await supertest(app).delete(`${GAMES}/${game.id}`).set(authHeader(player)).expect(403);

    assert.ok(await Game.findById(game.id));
  });

  for (const status of ["playing", "finished"]) {
    it(`returns 409 when the game is ${status}`, async () => {
      const game = await createGame(host, { status });

      const res = await supertest(app).delete(`${GAMES}/${game.id}`).set(authHeader(host)).expect(409);

      assert.equal(res.body.message, "Only a game that has not started can be deleted");
      assert.ok(await Game.findById(game.id));
    });
  }

  it("returns 404 for an unknown game", async () => {
    await supertest(app).delete(`${GAMES}/${unknownId()}`).set(authHeader(host)).expect(404);
  });

  it("returns 404 for an invalid id", async () => {
    await supertest(app).delete(`${GAMES}/not-an-id`).set(authHeader(host)).expect(404);
  });

  it("returns 401 without a token", async () => {
    const game = await createGame(host);

    await supertest(app).delete(`${GAMES}/${game.id}`).expect(401);
    assert.ok(await Game.findById(game.id));
  });
});

describe("POST /games/:id/players (join)", () => {
  const playersUrl = (game) => `${GAMES}/${game.id}/players`;

  it("adds the caller to a waiting game", async () => {
    const game = await createGame(host);

    const res = await supertest(app)
      .post(playersUrl(game))
      .set(authHeader(player))
      .send({ code: game.code })
      .expect(201)
      .expect("Content-Type", /json/);

    assert.equal(res.headers.location, `${playersUrl(game)}/${player.id}`);
    assert.deepEqual(res.body.players, [host.id, player.id]);
    assert.equal(res.body.rounds, undefined);
    assert.deepEqual((await Game.findById(game.id)).players.map(String), [host.id, player.id]);
  });

  it("accepts the code in lowercase", async () => {
    const game = await createGame(host);

    await supertest(app)
      .post(playersUrl(game))
      .set(authHeader(player))
      .send({ code: game.code.toLowerCase() })
      .expect(201);
  });

  it("always adds the caller, never a player sent in the body", async () => {
    const game = await createGame(host);
    const other = await createUser();

    const res = await supertest(app)
      .post(playersUrl(game))
      .set(authHeader(player))
      .send({ code: game.code, player: other.id, players: [other.id] })
      .expect(201);

    assert.deepEqual(res.body.players, [host.id, player.id]);
  });

  it("returns 422 when the code is missing", async () => {
    const game = await createGame(host);

    const res = await supertest(app).post(playersUrl(game)).set(authHeader(player)).send({}).expect(422);

    assert.deepEqual(res.body.errors, { code: "Code is required" });
  });

  it("returns 403 for a wrong invitation code", async () => {
    const game = await createGame(host, { code: "AAAAAA" });

    const res = await supertest(app)
      .post(playersUrl(game))
      .set(authHeader(player))
      .send({ code: "BBBBBB" })
      .expect(403);

    assert.equal(res.body.message, "Invalid invitation code");
    assert.deepEqual((await Game.findById(game.id)).players.map(String), [host.id]);
  });

  it("returns 409 when the game has already started", async () => {
    const game = await createGame(host, { status: "playing" });

    const res = await supertest(app)
      .post(playersUrl(game))
      .set(authHeader(player))
      .send({ code: game.code })
      .expect(409);

    assert.equal(res.body.message, "The game has already started");
  });

  it("returns 409 when the caller is already a player", async () => {
    const game = await createGame(host);

    const res = await supertest(app)
      .post(playersUrl(game))
      .set(authHeader(host))
      .send({ code: game.code })
      .expect(409);

    assert.equal(res.body.message, "You are already a player of this game");
  });

  it(`returns 409 when the game already has ${MAX_PLAYERS} players`, async () => {
    const others = [];
    for (let index = 1; index < MAX_PLAYERS; index += 1) {
      others.push(await createUser());
    }
    const game = await createGame(host, { players: [host.id, ...others.map((user) => user.id)] });

    const res = await supertest(app)
      .post(playersUrl(game))
      .set(authHeader(player))
      .send({ code: game.code })
      .expect(409);

    assert.equal(res.body.message, "The game is full");
    assert.equal((await Game.findById(game.id)).players.length, MAX_PLAYERS);
  });

  it("returns 404 for an unknown game", async () => {
    await supertest(app)
      .post(`${GAMES}/${unknownId()}/players`)
      .set(authHeader(player))
      .send({ code: "ABC123" })
      .expect(404);
  });

  it("returns 401 without a token", async () => {
    const game = await createGame(host);

    await supertest(app).post(playersUrl(game)).send({ code: game.code }).expect(401);
  });
});

describe("DELETE /games/:id/players/:userId (leave or remove)", () => {
  const playerUrl = (game, user) => `${GAMES}/${game.id}/players/${user.id ?? user}`;
  const playersOf = async (game) => (await Game.findById(game.id)).players.map(String);

  it("lets a player leave a waiting game", async () => {
    const game = await createGame(host, { players: [host.id, player.id] });

    const res = await supertest(app).delete(playerUrl(game, player)).set(authHeader(player)).expect(204);

    assert.equal(res.text, "");
    assert.deepEqual(await playersOf(game), [host.id]);
  });

  it("lets a player leave a game in progress", async () => {
    const game = await createGame(host, { players: [host.id, player.id], status: "playing" });

    await supertest(app).delete(playerUrl(game, player)).set(authHeader(player)).expect(204);

    assert.deepEqual(await playersOf(game), [host.id]);
  });

  it("lets the host remove a player", async () => {
    const game = await createGame(host, { players: [host.id, player.id] });

    await supertest(app).delete(playerUrl(game, player)).set(authHeader(host)).expect(204);

    assert.deepEqual(await playersOf(game), [host.id]);
  });

  it("returns 403 when a player tries to remove another player", async () => {
    const other = await createUser();
    const game = await createGame(host, { players: [host.id, player.id, other.id] });

    const res = await supertest(app).delete(playerUrl(game, other)).set(authHeader(player)).expect(403);

    assert.equal(res.body.message, "Only the host can remove another player");
    assert.deepEqual(await playersOf(game), [host.id, player.id, other.id]);
  });

  it("returns 403 when the caller is not in the game", async () => {
    const game = await createGame(host, { players: [host.id, player.id] });
    const outsider = await createUser();

    await supertest(app).delete(playerUrl(game, player)).set(authHeader(outsider)).expect(403);
  });

  it("returns 404 when the user is not a player of the game", async () => {
    const game = await createGame(host);

    const res = await supertest(app).delete(playerUrl(game, unknownId())).set(authHeader(host)).expect(404);

    assert.equal(res.body.message, "Player not found in this game");
  });

  it("returns 404 for an invalid user id", async () => {
    const game = await createGame(host);

    await supertest(app).delete(playerUrl(game, "not-an-id")).set(authHeader(host)).expect(404);
  });

  it("returns 409 when the host tries to leave", async () => {
    const game = await createGame(host, { players: [host.id, player.id] });

    const res = await supertest(app).delete(playerUrl(game, host)).set(authHeader(host)).expect(409);

    assert.equal(res.body.message, "The host cannot leave the game: delete it instead");
    assert.deepEqual(await playersOf(game), [host.id, player.id]);
  });

  it("returns 409 when the game is finished", async () => {
    const game = await createGame(host, { players: [host.id, player.id], status: "finished" });

    const res = await supertest(app).delete(playerUrl(game, player)).set(authHeader(player)).expect(409);

    assert.equal(res.body.message, "The game is finished");
    assert.deepEqual(await playersOf(game), [host.id, player.id]);
  });

  it("returns 404 for an unknown game", async () => {
    await supertest(app)
      .delete(`${GAMES}/${unknownId()}/players/${player.id}`)
      .set(authHeader(player))
      .expect(404);
  });

  it("returns 401 without a token", async () => {
    const game = await createGame(host, { players: [host.id, player.id] });

    await supertest(app).delete(playerUrl(game, player)).expect(401);
  });
});
