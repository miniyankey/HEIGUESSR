// Token and user helpers shared by the REST middlewares and the WebSocket server.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { jwtSecret } from "../config.js";
import {
  createToken,
  findUserByToken,
  readBearerToken,
  verifyToken,
} from "../lib/auth.js";
import { isAdmin } from "../middlewares/auth.js";
import { createAdmin, createUser, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

describe("createToken", () => {
  it("signs a token whose subject is the user ID and that expires", () => {
    const id = new mongoose.Types.ObjectId();

    const payload = jwt.verify(createToken(id), jwtSecret);

    assert.equal(payload.sub, id.toString());
    assert.ok(payload.exp > payload.iat);
  });
});

describe("readBearerToken", () => {
  it("returns the token of a bearer header, whatever the case of the scheme", () => {
    assert.equal(readBearerToken("Bearer abc.def"), "abc.def");
    assert.equal(readBearerToken("bearer abc.def"), "abc.def");
  });

  it("returns null for a missing header or another scheme", () => {
    assert.equal(readBearerToken(undefined), null);
    assert.equal(readBearerToken("Basic dXNlcjpwYXNz"), null);
    assert.equal(readBearerToken("Bearer "), null);
  });
});

describe("verifyToken", () => {
  it("returns the user ID of a valid token", () => {
    assert.equal(verifyToken(createToken("abc123")), "abc123");
  });

  it("returns null for a missing, forged or expired token", () => {
    assert.equal(verifyToken(undefined), null);
    assert.equal(verifyToken(""), null);
    assert.equal(verifyToken(jwt.sign({ sub: "abc123" }, "another-secret")), null);
    assert.equal(verifyToken(jwt.sign({ sub: "abc123", exp: 1 }, jwtSecret)), null);
  });

  it("returns null for a token without subject", () => {
    assert.equal(verifyToken(jwt.sign({}, jwtSecret)), null);
  });
});

describe("findUserByToken", () => {
  it("returns the user of a valid token", async () => {
    const user = await createUser();

    const found = await findUserByToken(tokenFor(user));

    assert.equal(found.id, user.id);
  });

  it("returns null for an invalid token", async () => {
    assert.equal(await findUserByToken("not-a-token"), null);
  });

  it("returns null when the account no longer exists", async () => {
    const user = await createUser();
    const token = tokenFor(user);
    await user.deleteOne();

    assert.equal(await findUserByToken(token), null);
  });
});

describe("isAdmin", () => {
  it("is true only for an admin", async () => {
    assert.equal(isAdmin(await createAdmin()), true);
    assert.equal(isAdmin(await createUser()), false);
    assert.equal(isAdmin(null), false);
  });
});
