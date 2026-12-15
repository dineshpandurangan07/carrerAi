"use strict";
const bcrypt = require("bcryptjs");
const { route, ok, HttpError, validEmail, validPassword } = require("../_lib/http");
const { getDb } = require("../_lib/db");
const { newId, setSession, publicUser } = require("../_lib/auth");

module.exports = route(["POST"], async (req, res, body) => {
  const email = String(body.email || "").trim().toLowerCase();
  const name = String(body.name || "").trim().replace(/\s+/g, " ");
  const password = body.password;
  if (name.length < 2 || name.length > 60) throw new HttpError(400, "VALIDATION", "Enter your name, 2 to 60 characters.", "a_name");
  if (!validEmail(email)) throw new HttpError(400, "VALIDATION", "Enter a valid email address, like name@college.edu.", "a_email");
  if (!validPassword(password)) throw new HttpError(400, "VALIDATION", "Use at least 8 characters with a letter and a number.", "a_pw");
  const db = await getDb();
  const users = db.collection("users");
  const existing = await users.findOne({ email });
  if (existing) {
    const msg = existing.passwordHash ? "An account with this email already exists. Sign in instead." : "This email already uses Google sign-in. Tap Continue with Google.";
    throw new HttpError(409, "EMAIL_TAKEN", msg, "a_email");
  }
  const user = { _id: newId(), email, name, passwordHash: await bcrypt.hash(password, 10), provider: "password", emailVerified: false, fails: 0, lockUntil: 0, createdAt: new Date() };
  try { await users.insertOne(user); }
  catch (e) { if (e && e.code === 11000) throw new HttpError(409, "EMAIL_TAKEN", "An account with this email already exists. Sign in instead.", "a_email"); throw e; }
  setSession(req, res, user._id);
  ok(res, { user: publicUser(user), state: null }, 201);
});
