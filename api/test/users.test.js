import assert from "node:assert/strict";
import { describe, it } from "node:test";
import supertest from "supertest";
import User from "../models/user.js";
import app from "../app.js";
import { authHeader, createAdmin, createUser, useTestDatabase } from "./helpers.js";

useTestDatabase();

describe("GET /users/me", () => {
  it("returns the profile of the authenticated player", async () => {
    const user = await createUser({ username: "alice", firstname: "Alice" });

    const res = await supertest(app)
      .get("/api/v1/users/me")
      .set(authHeader(user))
      .expect(200)
      .expect("Content-Type", /json/);

    assert.equal(res.body._id, user.id);
    assert.equal(res.body.username, "alice");
    assert.equal(res.body.firstname, "Alice");
    assert.equal(res.body.role, "player");
    assert.equal(res.body.hash, undefined);
    assert.equal(res.body.__v, undefined);
  });

  it("tells an admin they are admin", async () => {
    const admin = await createAdmin();

    const res = await supertest(app).get("/api/v1/users/me").set(authHeader(admin)).expect(200);

    assert.equal(res.body.role, "admin");
  });

  it("returns 401 without a token", async () => {
    const res = await supertest(app).get("/api/v1/users/me").expect(401);

    assert.equal(res.headers["www-authenticate"], "Bearer");
  });

  it("returns 401 when the account was deleted", async () => {
    const user = await createUser();
    const header = authHeader(user);
    await user.deleteOne();

    const res = await supertest(app).get("/api/v1/users/me").set(header).expect(401);

    assert.equal(res.body.message, "Your account no longer exists");
  });
});


describe("PATCH /users/me", () => {
  it("updates the allowed fields of the profile", async () => {
    const user = await createUser({ username: "alice" });

    const res = await supertest(app)
      .patch("/api/v1/users/me")
      .set(authHeader(user))
      .send({ username: "alice_2", firstname: "Alice", lastname: "Martin" })
      .expect(200)
      .expect("Content-Type", /json/);

    assert.equal(res.body.username, "alice_2");
    assert.equal(res.body.firstname, "Alice");
    assert.equal(res.body.lastname, "Martin");
    assert.equal(res.body.hash, undefined);

    const saved = await User.findById(user.id);
    assert.equal(saved.username, "alice_2");
  });

  it("ignores role and other fields that are not editable", async () => {
    const user = await createUser();

    const res = await supertest(app)
      .patch("/api/v1/users/me")
      .set(authHeader(user))
      .send({ role: "admin", hash: "hacked", firstname: "Bob" })
      .expect(200);

    assert.equal(res.body.role, "player");
    assert.equal(res.body.firstname, "Bob");
    const saved = await User.findById(user.id).select("+hash");
    assert.equal(saved.role, "player");
    assert.notEqual(saved.hash, "hacked");
  });

  it("returns 422 when a field is invalid", async () => {
    const user = await createUser();

    const res = await supertest(app)
      .patch("/api/v1/users/me")
      .set(authHeader(user))
      .send({ email: "not-an-email" })
      .expect(422);

    assert.ok(res.body.errors.email);
  });

  it("returns 409 when the username is already taken", async () => {
    await createUser({ username: "taken" });
    const user = await createUser();

    await supertest(app)
      .patch("/api/v1/users/me")
      .set(authHeader(user))
      .send({ username: "taken" })
      .expect(409);
  });

  it("returns 401 without a token", async () => {
    await supertest(app).patch("/api/v1/users/me").send({ firstname: "X" }).expect(401);
  });
});

describe("DELETE /users/me", () => {
  it("deletes the account of the authenticated user", async () => {
    const user = await createUser();

    await supertest(app).delete("/api/v1/users/me").set(authHeader(user)).expect(204);

    assert.equal(await User.findById(user.id), null);
  });

  it("returns 401 without a token", async () => {
    await supertest(app).delete("/api/v1/users/me").expect(401);
  });
});

describe("GET /users/:id", () => {
  it("returns the public profile of another user", async () => {
    const viewer = await createUser();
    const other = await createUser({ username: "bob", firstname: "Bob" });

    const res = await supertest(app)
      .get(`/api/v1/users/${other.id}`)
      .set(authHeader(viewer))
      .expect(200)
      .expect("Content-Type", /json/);

    assert.equal(res.body._id, other.id);
    assert.equal(res.body.username, "bob");
    assert.equal(res.body.firstname, "Bob");
    assert.equal(res.body.email, undefined);
    assert.equal(res.body.role, undefined);
    assert.equal(res.body.hash, undefined);
  });

  it("returns 404 when the user does not exist", async () => {
    const viewer = await createUser();
    const other = await createUser();
    await other.deleteOne();

    await supertest(app).get(`/api/v1/users/${other.id}`).set(authHeader(viewer)).expect(404);
  });

  it("returns 404 when the id is invalid", async () => {
    const viewer = await createUser();

    await supertest(app).get("/api/v1/users/not-an-id").set(authHeader(viewer)).expect(404);
  });

  it("returns 401 without a token", async () => {
    const other = await createUser();

    await supertest(app).get(`/api/v1/users/${other.id}`).expect(401);
  });
});