"use strict";
// "Continue with Google": the browser opens Google's real account chooser (Google Identity Services),
// then sends us the access token. We verify it with Google, check it was issued for OUR client id,
// and require a verified email before signing the user in.
const { route, ok, HttpError } = require("../_lib/http");
const { getDb } = require("../_lib/db");
const { newId, setSession, publicUser } = require("../_lib/auth");

async function getJson(url, headers) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(url, { headers, signal: ctl.signal });
    return { status: r.status, json: await r.json().catch(() => ({})) };
  } finally { clearTimeout(t); }
}

module.exports = route(["POST"], async (req, res, body) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw new HttpError(503, "GOOGLE_NOT_CONFIGURED", "Google sign-in isn't set up yet. Add GOOGLE_CLIENT_ID in the server settings.");
  const token = body.accessToken;
  if (typeof token !== "string" || token.length < 20 || token.length > 4096) throw new HttpError(400, "VALIDATION", "Google sign-in failed. Try again.");
  let info, profile;
  try {
    info = await getJson("https://oauth2.googleapis.com/tokeninfo?access_token=" + encodeURIComponent(token));
    if (info.status !== 200) throw new HttpError(401, "GOOGLE_REJECTED", "Google didn't accept that sign-in. Try again.");
    if (info.json.aud !== clientId && info.json.azp !== clientId) throw new HttpError(401, "GOOGLE_AUDIENCE", "That Google sign-in wasn't issued for this site.");
    profile = await getJson("https://www.googleapis.com/oauth2/v3/userinfo", { Authorization: "Bearer " + token });
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(502, "GOOGLE_UNREACHABLE", "Couldn't reach Google just now. Try again in a moment.");
  }
  const p = profile.json || {};
  const email = String(p.email || info.json.email || "").toLowerCase();
  const verified = p.email_verified === true || p.email_verified === "true" || info.json.email_verified === "true";
  if (!email || !verified) throw new HttpError(401, "GOOGLE_UNVERIFIED", "That Google account doesn't have a verified email.");
  const name = String(p.name || email.split("@")[0]).slice(0, 60);

  const db = await getDb();
  const users = db.collection("users");
  let user = await users.findOne({ email });
  if (!user) {
    user = { _id: newId(), email, name, provider: "google", emailVerified: true, picture: p.picture || null, fails: 0, lockUntil: 0, createdAt: new Date() };
    await users.insertOne(user);
  } else {
    const set = { emailVerified: true, picture: p.picture || user.picture || null, fails: 0, lockUntil: 0 };
    // Anyone could have pre-registered this email with a password they chose and never proved they own it.
    // Google proves ownership, so if the email was never verified we drop that old password.
    if (user.passwordHash && !user.emailVerified) { set.passwordHash = null; set.provider = "google"; }
    await users.updateOne({ _id: user._id }, { $set: set });
    user = { ...user, ...set };
  }
  const st = await db.collection("states").findOne({ _id: user._id });
  setSession(req, res, user._id);
  ok(res, { user: publicUser(user), state: st ? st.state : null });
});
