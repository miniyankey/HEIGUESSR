import express from "express";
import createError from "http-errors";
import { authenticate, loadCurrentUser } from "../middlewares/auth.js";
import { pickFields } from "../middlewares/resources.js";
import User from "../models/user.js";

const router = express.Router();

// Fields users may change on their own profile; role and hash never change here
const EDITABLE_FIELDS = ["username", "email", "firstname", "lastname"];

// What other players may see of a user (no email, no role)
const PUBLIC_FIELDS = "username firstname lastname createdAt";

// Profile of the authenticated user, including the role, so the client knows
// whether to show the admin screens.
router.get("/me", authenticate, loadCurrentUser, function (req, res) {
  res.send(req.currentUser);
});

router.patch("/me", authenticate, loadCurrentUser, async function (req, res) {
  req.currentUser.set(pickFields(req.body, EDITABLE_FIELDS));
  await req.currentUser.save();
  res.send(req.currentUser);
});

router.delete("/me", authenticate, loadCurrentUser, async function (req, res) {
  await req.currentUser.deleteOne();
  res.sendStatus(204);
});

// Declared after /me, otherwise Express would read "me" as an id
router.get("/:id", authenticate, async function (req, res) {
  const user = await User.findById(req.params.id).select(PUBLIC_FIELDS);
  if (!user) {
    throw createError(404, "User not found");
  }
  res.send(user);
});

export default router;
