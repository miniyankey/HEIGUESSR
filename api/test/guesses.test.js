import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import mongoose from "mongoose";
import supertest from "supertest";
import app from "../app.js";
import Guess from "../models/guess.js";
import { MAX_SCORE } from "../lib/score.js";
import { authHeader, createGame, createSpots, createUser, useTestDatabase } from "./helpers.js";

useTestDatabase();

const guessesUrl = (gameId) => `/api/v1/games/${gameId}/guesses`;

let host;
let player;
let spot;
let game;
beforeEach(async () => {
  host = await createUser();
  player = await createUser();
  // createSpots puts the first spot at { x: 10, y: 20 } on a new floor
  [spot] = await createSpots(1);
  game = await createGame(host, {
    players: [host.id, player.id],
    roundCount: 1,
    status: "playing",
    currentRound: 0,
    rounds: [{ spot: spot.id, startedAt: new Date() }],
  });
});

const unknownId = () => new mongoose.Types.ObjectId().toString();

describe("POST /games/:id/guesses", () => {
  it("saves the guess of the current round with the maximum score for a perfect answer", async () => {
    const res = await supertest(app)
      .post(guessesUrl(game.id))
      .set(authHeader(player))
      .send({ floor: spot.floor.toString(), position: { x: 10, y: 20 } })
      .expect(201)
      .expect("Content-Type", /json/);

    assert.equal(res.headers.location, `${guessesUrl(game.id)}/${res.body._id}`);
    assert.equal(res.body.game, game.id);
    assert.equal(res.body.player, player.id);
    assert.equal(res.body.round, 0);
    assert.equal(res.body.floor, spot.floor.toString());
    assert.deepEqual(res.body.position, { x: 10, y: 20 });
    assert.equal(res.body.distance, 0);
    assert.equal(res.body.score, MAX_SCORE);
    assert.equal(await Guess.countDocuments(), 1);
  });

  it("gives a lower score to a guess farther from the spot", async () => {
    const res = await supertest(app)
      .post(guessesUrl(game.id))
      .set(authHeader(player))
      .send({ floor: spot.floor.toString(), position: { x: 13, y: 24 } })
      .expect(201);

    assert.equal(res.body.distance, 5);
    assert.equal(res.body.score, 3033);
  });

  it("gives 0 and no distance to a guess on another floor", async () => {
    const [otherSpot] = await createSpots(1);

    const res = await supertest(app)
      .post(guessesUrl(game.id))
      .set(authHeader(player))
      .send({ floor: otherSpot.floor.toString(), position: { x: 10, y: 20 } })
      .expect(201);

    assert.equal(res.body.distance, null);
    assert.equal(res.body.score, 0);
  });

  it("ignores the game, player, round and score sent by the client", async () => {
    const res = await supertest(app)
      .post(guessesUrl(game.id))
      .set(authHeader(player))
      .send({
        floor: spot.floor.toString(),
        position: { x: 90, y: 90 },
        game: unknownId(),
        player: host.id,
        round: 3,
        distance: 0,
        score: 999999,
      })
      .expect(201);

    assert.equal(res.body.game, game.id);
    assert.equal(res.body.player, player.id);
    assert.equal(res.body.round, 0);
    assert.ok(res.body.score < 10);
  });

  it("returns 409 when the player already answered this round", async () => {
    await Guess.create({
      game: game.id,
      player: player.id,
      round: 0,
      floor: spot.floor,
      position: { x: 50, y: 50 },
      score: 10,
    });

    const res = await supertest(app)
      .post(guessesUrl(game.id))
      .set(authHeader(player))
      .send({ floor: spot.floor.toString(), position: { x: 10, y: 20 } })
      .expect(409);

    assert.equal(res.body.message, "You already answered this round");
    assert.equal(await Guess.countDocuments(), 1);
  });

  it("returns 409 when the game has not started", async () => {
    const waitingGame = await createGame(host, { players: [host.id, player.id] });

    const res = await supertest(app)
      .post(guessesUrl(waitingGame.id))
      .set(authHeader(player))
      .send({ floor: spot.floor.toString(), position: { x: 10, y: 20 } })
      .expect(409);

    assert.equal(res.body.message, "The game is not in progress");
  });

  it("returns 409 when the game is finished", async () => {
    game.status = "finished";
    await game.save();

    await supertest(app)
      .post(guessesUrl(game.id))
      .set(authHeader(player))
      .send({ floor: spot.floor.toString(), position: { x: 10, y: 20 } })
      .expect(409);
  });

  it("returns 409 when the spot of the round was deleted", async () => {
    await spot.deleteOne();

    const res = await supertest(app)
      .post(guessesUrl(game.id))
      .set(authHeader(player))
      .send({ floor: spot.floor.toString(), position: { x: 10, y: 20 } })
      .expect(409);

    assert.equal(res.body.message, "The spot of this round no longer exists");
  });

  it("returns 422 with a message per missing field", async () => {
    const res = await supertest(app).post(guessesUrl(game.id)).set(authHeader(player)).send({}).expect(422);

    assert.deepEqual(res.body.errors, {
      floor: "Floor is required",
      position: "Position is required",
    });
  });

  it("returns 422 when the floor does not exist", async () => {
    const res = await supertest(app)
      .post(guessesUrl(game.id))
      .set(authHeader(player))
      .send({ floor: unknownId(), position: { x: 10, y: 20 } })
      .expect(422);

    assert.deepEqual(res.body.errors, { floor: "Floor must reference an existing floor" });
  });

  it("returns 422 for a position beyond the plan", async () => {
    const res = await supertest(app)
      .post(guessesUrl(game.id))
      .set(authHeader(player))
      .send({ floor: spot.floor.toString(), position: { x: 100.5, y: 250 } })
      .expect(422);

    assert.deepEqual(res.body.errors, {
      "position.x": "X must be between 0 and 100",
      "position.y": "Y must be between 0 and 100",
    });
  });

  it("returns 422 for a negative position", async () => {
    const res = await supertest(app)
      .post(guessesUrl(game.id))
      .set(authHeader(player))
      .send({ floor: spot.floor.toString(), position: { x: -1, y: 20 } })
      .expect(422);

    assert.deepEqual(res.body.errors, { "position.x": "X must be between 0 and 100" });
  });

  it("returns 403 for a user who is not a player of the game", async () => {
    const outsider = await createUser();

    await supertest(app)
      .post(guessesUrl(game.id))
      .set(authHeader(outsider))
      .send({ floor: spot.floor.toString(), position: { x: 10, y: 20 } })
      .expect(403);

    assert.equal(await Guess.countDocuments(), 0);
  });

  it("returns 404 for an unknown game", async () => {
    await supertest(app)
      .post(guessesUrl(unknownId()))
      .set(authHeader(player))
      .send({ floor: spot.floor.toString(), position: { x: 10, y: 20 } })
      .expect(404);
  });

  it("returns 401 without a token", async () => {
    await supertest(app)
      .post(guessesUrl(game.id))
      .send({ floor: spot.floor.toString(), position: { x: 10, y: 20 } })
      .expect(401);
  });
});
