import { after, before, beforeEach } from "node:test";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { jwtSecret } from "../config.js";
import Upload from "../models/upload.js";
import User from "../models/user.js";
import Floor from "../models/floor.js";
import Game from "../models/game.js";
import Spot from "../models/spot.js";

/**
 * Gives the current test file its own empty in-memory MongoDB: started once
 * for the file, emptied before each test, stopped at the end.
 */
export function useTestDatabase() {
  let mongoServer;

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    // Build unique indexes now, so duplicate checks behave as in production
    await mongoose.connection.syncIndexes();
  });

  beforeEach(async () => {
    const collections = await mongoose.connection.db.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
  });

  after(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });
}

export const DEFAULT_PASSWORD = "correct-horse";

let userCounter = 0;

/** Creates a user directly in the database (not through the API). */
export async function createUser(properties = {}) {
  userCounter += 1;
  const { password = DEFAULT_PASSWORD, ...rest } = properties;
  return User.create({
    username: `user_${userCounter}`,
    email: `user${userCounter}@example.com`,
    hash: await bcrypt.hash(password, 4), // low cost: faster tests
    ...rest,
  });
}

/** Creates an admin directly in the database. */
export function createAdmin(properties = {}) {
  return createUser({ role: "admin", ...properties });
}

/** Returns a valid JWT for the user, as POST /auth/login would. */
export function tokenFor(user, options = { expiresIn: "1h" }) {
  return jwt.sign({ sub: user.id }, jwtSecret, options);
}

/** Authorization header for supertest's .set(). */
export function authHeader(user) {
  return { Authorization: `Bearer ${tokenFor(user)}` };
}

let uploadCounter = 0;

/** Registers an image directly in the database, as if uploaded to Cloudinary. */
export function createUpload(owner, properties = {}) {
  uploadCounter += 1;
  const publicId = `heiguessr/${owner.id}/upload-${uploadCounter}`;
  return Upload.create({
    publicId,
    url: `https://res.cloudinary.com/test-cloud/image/upload/v1/${publicId}.png`,
    format: "png",
    bytes: 2048,
    width: 1200,
    height: 800,
    owner: owner.id,
    ...properties,
  });
}

export async function createGame(host, properties = {}) {
  return Game.create({ host: host.id, players: [host.id], ...properties });
}

let floorCounter = 0;

/** Creates `count` spots on a new floor, with their admin, plan and pictures. */
export async function createSpots(count) {
  floorCounter += 1;
  const admin = await createAdmin();
  const plan = await createUpload(admin);
  const floor = await Floor.create({
    building: "Cheseaux",
    level: floorCounter,
    letters: [String.fromCharCode(64 + (floorCounter % 26 || 26))],
    name: `Level ${floorCounter}`,
    plan: plan.id,
  });
  const spots = [];
  for (let index = 0; index < count; index += 1) {
    const image = await createUpload(admin);
    spots.push(
      await Spot.create({
        name: `Spot ${index + 1}`,
        floor: floor.id,
        image: image.id,
        position: { x: 10 + index, y: 20 + index },
        createdBy: admin.id,
      }),
    );
  }
  return spots;
}
