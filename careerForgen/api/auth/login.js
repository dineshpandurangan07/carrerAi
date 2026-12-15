"use strict";
const bcrypt = require("bcryptjs");
const { route, ok, HttpError, validEmail } = require("../_lib/http");
const { getDb } = require("../_lib/db");
const { setSession, publicUser } = require("../_lib/auth");

const DUMMY = bcrypt.hashSync("not-a-real-password-1", 10); // keeps timing similar when the email is unknown
const MAX_FAILS = 5, LOCK_MS = 30 * 1000;

module.exports = route(["POST"], async (req, res, body) => {
  const email = String(body.email || "").trim().toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  if (!validEmail(email) || !password) throw new HttpError(400, "VALIDATION", "Enter your email and password.", validEmail(email) ? "a_pw" : "a_email");
  const db = await getDb();
  const users = db.collection("users");
  const user = await users.findOne({ email });
  if (user && user.lockUntil && user.lockUntil > Date.now()) {
    throw new HttpError(429, "LOCKED", `Too many attempts. Try again in ${Math.ceil((user.lockUntil - Date.now()) / 1000)} seconds.`);
  }
  if (user && !user.passwordHash) throw new HttpError(401, "USE_GOOGLE", "This account uses Google. Tap Continue with Google instead.");
  const good = await bcrypt.compare(password.slice(0, 200), user ? user.passwordHash : DUMMY);
  if (!user || !good) {
    if (user) {
      const fails = (user.fails || 0) + 1;
      await users.updateOne({ _id: user._id }, { $set: fails >= MAX_FAILS ? { fails: 0, lockUntil: Date.now() + LOCK_MS } : { fails } });
    }
    throw new HttpError(401, "BAD_CREDENTIALS", "The email or password is incorrect.");
  }
  if (user.fails || user.lockUntil) await users.updateOne({ _id: user._id }, { $set: { fails: 0, lockUntil: 0 } });
  const st = await db.collection("states").findOne({ _id: user._id });
  setSession(req, res, user._id);
  ok(res, { user: publicUser(user), state: st ? st.state : null });
});
