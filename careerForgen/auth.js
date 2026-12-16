"use strict";
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { HttpError } = require("./http");
const { getDb } = require("./db");

const COOKIE = "cf_session";
const MAX_AGE = 7 * 24 * 3600;

function secret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw new HttpError(503, "AUTH_NOT_CONFIGURED", "Sign-in isn't set up yet. Add a JWT_SECRET of at least 32 characters in the server settings.");
  return s;
}
const newId = () => crypto.randomUUID();

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function isSecure(req) {
  return (req.headers["x-forwarded-proto"] || "").split(",")[0] === "https" || process.env.NODE_ENV === "production";
}
function setSession(req, res, userId) {
  const token = jwt.sign({ sub: userId }, secret(), { expiresIn: MAX_AGE });
  res.setHeader("Set-Cookie", `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${isSecure(req) ? "; Secure" : ""}`);
}
function clearSession(req, res) {
  res.setHeader("Set-Cookie", `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isSecure(req) ? "; Secure" : ""}`);
}
async function currentUser(req) {
  const token = parseCookies(req)[COOKIE];
  if (!token) return null;
  let payload;
  try { payload = jwt.verify(token, secret()); } catch (e) { if (e instanceof HttpError) throw e; return null; }
  const db = await getDb();
  const user = await db.collection("users").findOne({ _id: payload.sub });
  return user || null;
}
async function requireUser(req) {
  const u = await currentUser(req);
  if (!u) throw new HttpError(401, "UNAUTHENTICATED", "Please sign in to continue.");
  return u;
}
const serverMode = () => !!(process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32 && (process.env.USE_MEMORY_DB === "1" || process.env.MONGODB_URI));
const ipHits = global.__cfIp || (global.__cfIp = new Map());
// Signed-in + rate-limited per student when the database is configured; otherwise a simple per-IP limit so
// the site still works with zero setup (accounts then live in the browser).
async function gate(req, bucket, max, windowSec) {
  if (serverMode()) { const u = await requireUser(req); await rateLimit(u._id, bucket, max, windowSec); return u; }
  const ip = String(req.headers["x-forwarded-for"] || (req.socket && req.socket.remoteAddress) || "?").split(",")[0].trim();
  const key = bucket + ":" + ip, now = Date.now();
  const h = ipHits.get(key) || { n: 0, reset: now + windowSec * 1000 };
  if (now > h.reset) { h.n = 0; h.reset = now + windowSec * 1000; }
  h.n++; ipHits.set(key, h);
  if (ipHits.size > 5000) ipHits.clear();
  if (h.n > max) throw new HttpError(429, "RATE_LIMITED", "You're going a bit fast. Please wait a little and try again.");
  return null;
}
const publicUser = (u) => ({ id: u._id, email: u.email, name: u.name, provider: u.provider, picture: u.picture || null });

async function rateLimit(userId, bucket, max, windowSec) {
  const db = await getDb();
  const slot = Math.floor(Date.now() / (windowSec * 1000));
  const id = `${bucket}:${userId}:${slot}`;
  await db.collection("usage").updateOne({ _id: id }, { $inc: { n: 1 }, $setOnInsert: { expireAt: new Date(Date.now() + windowSec * 2000) } }, { upsert: true });
  const row = await db.collection("usage").findOne({ _id: id });
  if (row && row.n > max) throw new HttpError(429, "RATE_LIMITED", "You're going a bit fast. Please wait a little and try again.");
}

module.exports = { serverMode, gate, newId, setSession, clearSession, currentUser, requireUser, publicUser, rateLimit };
