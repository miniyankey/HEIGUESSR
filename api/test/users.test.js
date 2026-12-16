import assert from "node:assert/strict";
import { describe, it } from "node:test";
import supertest from "supertest";
import app from "../app.js";
import User from "../models/user.js";
import { authHeader, createAdmin, createUser, useTestDatabase } from "./helpers.js";

useTestDatabase();

const USERS = "/api/v1/users";
const ME = `${USERS}/me`;

describe("GET /users/me", () => {
  it("returns the profile of the authenticated player", async () => {
    const user = await createUser({ username: "alice", firstname: "Alice" });

    const res = await supertest(app).get(ME).set(authHeader(user)).expect(200).expect("Content-Type", /json/);

    assert.equal(res.body._id, user.id);
    assert.equal(res.body.username, "alice");
    assert.equal(res.body.firstname, "Alice");
    assert.equal(res.body.role, "player");
    assert.equal(res.body.hash, undefined);
    assert.equal(res.body.__v, undefined);
  });

  it("tells an admin they are admin", async () => {
    const admin = await createAdmin();

    const res = await supertest(app).get(ME).set(authHeader(admin)).expect(200);

    assert.equal(res.body.role, "admin");
  });

  it("returns 401 without a token", async () => {
    const res = await supertest(app).get(ME).expect(401);

    assert.equal(res.headers["www-authenticate"], "Bearer");
  });

  it("returns 401 when the account was deleted", async () => {
    const user = await createUser();
    const header = authHeader(user);
    await user.deleteOne();

    const res = await supertest(app).get(ME).set(header).expect(401);

    assert.equal(res.body.message, "Your account no longer exists");
  });
});

describe("PATCH /users/me", () => {
  it("updates every editable field", async () => {
    const user = await createUser({ username: "alice" });

    const res = await supertest(app)
      .patch(ME)
      .set(authHeader(user))
      .send({ username: "alice_2", email: "alice2@example.com", firstname: "Alice", lastname: "Martin" })
      .expect(200)
      .expect("Content-Type", /json/);

    assert.equal(res.body._id, user.id);
    assert.equal(res.body.username, "alice_2");
    assert.equal(res.body.email, "alice2@example.com");
    assert.equal(res.body.firstname, "Alice");
    assert.equal(res.body.lastname, "Martin");
    assert.equal(res.body.role, "player");
    assert.equal(res.body.hash, undefined);
    assert.equal(res.body.__v, undefined);

    const saved = await User.findById(user.id);
    assert.equal(saved.username, "alice_2");
    assert.equal(saved.email, "alice2@example.com");
    assert.equal(saved.firstname, "Alice");
    assert.equal(saved.lastname, "Martin");
  });

  it("changes only the given fields", async () => {
    const user = await createUser({ username: "alice", firstname: "Alice", lastname: "Martin" });

    const res = await supertest(app).patch(ME).set(authHeader(user)).send({ lastname: "Durand" }).expect(200);

    assert.equal(res.body.username, "alice");
    assert.equal(res.body.email, user.email);
    assert.equal(res.body.firstname, "Alice");
    assert.equal(res.body.lastname, "Durand");
  });

  it("changes nothing with an empty body", async () => {
    const user = await createUser({ username: "alice", firstname: "Alice" });

    const res = await supertest(app).patch(ME).set(authHeader(user)).expect(200);

    assert.equal(res.body.username, "alice");
    assert.equal(res.body.firstname, "Alice");
    const saved = await User.findById(user.id);
    assert.equal(saved.username, "alice");
    assert.equal(saved.email, user.email);
  });

  it("trims the text fields and stores the email in lowercase", async () => {
    const user = await createUser();

    const res = await supertest(app)
      .patch(ME)
      .set(authHeader(user))
      .send({ username: "  bob  ", email: "  Bob@Example.COM ", firstname: " Bob ", lastname: " Martin " })
      .expect(200);

    assert.equal(res.body.username, "bob");
    assert.equal(res.body.email, "bob@example.com");
    assert.equal(res.body.firstname, "Bob");
    assert.equal(res.body.lastname, "Martin");
  });

  it("accepts the maximum lengths", async () => {
    const user = await createUser();

    const res = await supertest(app)
      .patch(ME)
      .set(authHeader(user))
      .send({ username: "a".repeat(30), firstname: "f".repeat(50), lastname: "l".repeat(50) })
      .expect(200);

    assert.equal(res.body.username, "a".repeat(30));
    assert.equal(res.body.firstname.length, 50);
    assert.equal(res.body.lastname.length, 50);
  });

  it("accepts the current username and email of the caller", async () => {
    const user = await createUser({ username: "alice" });

    const res = await supertest(app)
      .patch(ME)
      .set(authHeader(user))
      .send({ username: "alice", email: user.email })
      .expect(200);

    assert.equal(res.body.username, "alice");
  });

  it("ignores the role, the password, the hash and the dates", async () => {
    const user = await createUser();

    const res = await supertest(app)
      .patch(ME)
      .set(authHeader(user))
      .send({ role: "admin", password: "new-password", hash: "hacked", createdAt: "2000-01-01T00:00:00.000Z" })
      .expect(200);

    assert.equal(res.body.role, "player");
    assert.equal(res.body.hash, undefined);
    assert.equal(res.body.createdAt, user.createdAt.toISOString());
    const saved = await User.findById(user.id).select("+hash");
    assert.equal(saved.role, "player");
    assert.equal(saved.hash, user.hash);
  });

  it("updates only the caller, even with the id of another user in the body", async () => {
    const user = await createUser();
    const other = await createUser({ username: "other", firstname: "Other" });

    const res = await supertest(app)
      .patch(ME)
      .set(authHeader(user))
      .send({ _id: other.id, firstname: "Changed" })
      .expect(200);

    assert.equal(res.body._id, user.id);
    assert.equal(res.body.firstname, "Changed");
    const untouched = await User.findById(other.id);
    assert.equal(untouched.username, "other");
    assert.equal(untouched.firstname, "Other");
  });

  const invalidFields = [
    { field: "username", value: "", message: "Username is required" },
    { field: "username", value: "ab", message: "Username must be at least 3 characters" },
    { field: "username", value: "a".repeat(31), message: "Username must be at most 30 characters" },
    { field: "username", value: "bob!", message: "Username can only contain letters, numbers and underscores" },
    { field: "username", value: "bob martin", message: "Username can only contain letters, numbers and underscores" },
    { field: "email", value: "", message: "Email is required" },
    { field: "email", value: "not-an-email", message: "Invalid email address" },
    { field: "firstname", value: "f".repeat(51), message: "Firstname must be at most 50 characters" },
    { field: "lastname", value: "l".repeat(51), message: "Lastname must be at most 50 characters" },
  ];

  for (const { field, value, message } of invalidFields) {
    it(`returns 422 for ${field} ${JSON.stringify(value.length > 10 ? `${value.length} characters` : value)}`, async () => {
      const user = await createUser();

      const res = await supertest(app)
        .patch(ME)
        .set(authHeader(user))
        .send({ [field]: value })
        .expect(422);

      assert.equal(res.body.message, "Validation failed");
      assert.equal(res.body.errors[field], message);
      const saved = await User.findById(user.id);
      assert.equal(saved[field], user[field]);
    });
  }

  it("returns 422 with a message per invalid field and saves nothing", async () => {
    const user = await createUser({ firstname: "Alice" });

    const res = await supertest(app)
      .patch(ME)
      .set(authHeader(user))
      .send({ username: "ab", email: "nope", firstname: "Bob" })
      .expect(422);

    assert.deepEqual(Object.keys(res.body.errors).sort(), ["email", "username"]);
    const saved = await User.findById(user.id);
    assert.equal(saved.firstname, "Alice");
  });

  it("returns 409 when the username is used by another account", async () => {
    await createUser({ username: "taken" });
    const user = await createUser();

    const res = await supertest(app).patch(ME).set(authHeader(user)).send({ username: "taken" }).expect(409);

    assert.equal(res.body.message, "username already in use");
  });

  it("returns 409 when the email is used by another account, whatever its case", async () => {
    await createUser({ email: "taken@example.com" });
    const user = await createUser();

    const res = await supertest(app)
      .patch(ME)
      .set(authHeader(user))
      .send({ email: "TAKEN@example.com" })
      .expect(409);

    assert.equal(res.body.message, "email already in use");
    const saved = await User.findById(user.id);
    assert.equal(saved.email, user.email);
  });

  it("returns 400 for a malformed JSON body", async () => {
    const user = await createUser();

    await supertest(app)
      .patch(ME)
      .set(authHeader(user))
      .set("Content-Type", "application/json")
      .send("{ not json")
      .expect(400);
  });

  it("returns 401 without a token", async () => {
    const res = await supertest(app).patch(ME).send({ firstname: "X" }).expect(401);

    assert.equal(res.headers["www-authenticate"], "Bearer");
  });

  it("returns 401 when the account was deleted", async () => {
    const user = await createUser();
    const header = authHeader(user);
    await user.deleteOne();

    const res = await supertest(app).patch(ME).set(header).send({ firstname: "X" }).expect(401);

    assert.equal(res.body.message, "Your account no longer exists");
  });
});

describe("DELETE /users/me", () => {
  it("deletes only the account of the caller", async () => {
    const user = await createUser();
    const other = await createUser();

    const res = await supertest(app).delete(ME).set(authHeader(user)).expect(204);

    assert.equal(res.text, "");
    assert.equal(await User.findById(user.id), null);
    assert.ok(await User.findById(other.id));
  });

  it("returns 401 without a token", async () => {
    const res = await supertest(app).delete(ME).expect(401);

    assert.equal(res.headers["www-authenticate"], "Bearer");
  });

  it("returns 401 when the account was already deleted", async () => {
    const user = await createUser();
    const header = authHeader(user);
    await user.deleteOne();

    const res = await supertest(app).delete(ME).set(header).expect(401);

    assert.equal(res.body.message, "Your account no longer exists");
  });
});

describe("GET /users/:id", () => {
  it("returns the public profile of another user", async () => {
    const viewer = await createUser();
    const other = await createUser({ username: "bob", firstname: "Bob", lastname: "Martin" });

    const res = await supertest(app)
      .get(`${USERS}/${other.id}`)
      .set(authHeader(viewer))
      .expect(200)
      .expect("Content-Type", /json/);

    assert.deepEqual(Object.keys(res.body).sort(), ["_id", "createdAt", "firstname", "lastname", "username"]);
    assert.equal(res.body._id, other.id);
    assert.equal(res.body.username, "bob");
    assert.equal(res.body.firstname, "Bob");
    assert.equal(res.body.lastname, "Martin");
  });

  it("never shows the role of an admin", async () => {
    const viewer = await createUser();
    const admin = await createAdmin();

    const res = await supertest(app).get(`${USERS}/${admin.id}`).set(authHeader(viewer)).expect(200);

    assert.equal(res.body.role, undefined);
    assert.equal(res.body.email, undefined);
  });

  it("returns 404 when the user does not exist", async () => {
    const viewer = await createUser();
    const other = await createUser();
    await other.deleteOne();

    const res = await supertest(app).get(`${USERS}/${other.id}`).set(authHeader(viewer)).expect(404);

    assert.equal(res.body.message, "User not found");
  });

  it("returns 404 when the id is invalid", async () => {
    const viewer = await createUser();

    await supertest(app).get(`${USERS}/not-an-id`).set(authHeader(viewer)).expect(404);
  });

  it("returns 401 without a token", async () => {
    const other = await createUser();

    await supertest(app).get(`${USERS}/${other.id}`).expect(401);
  });
});

describe("Changing another user's account", () => {
  it("has no PATCH /users/:id: the other user is left unchanged", async () => {
    const user = await createUser();
    const other = await createUser({ firstname: "Other" });

    await supertest(app).patch(`${USERS}/${other.id}`).set(authHeader(user)).send({ firstname: "Changed" }).expect(404);

    const untouched = await User.findById(other.id);
    assert.equal(untouched.firstname, "Other");
  });

  it("has no DELETE /users/:id: the other user still exists", async () => {
    const user = await createUser();
    const other = await createUser();

    await supertest(app).delete(`${USERS}/${other.id}`).set(authHeader(user)).expect(404);

    assert.ok(await User.findById(other.id));
  });
});
