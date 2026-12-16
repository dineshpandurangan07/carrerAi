"use strict";
const { route, ok } = require("./_lib/http");
const { serverMode } = require("./_lib/auth");
// Public: tells the browser what this deployment supports (never returns secrets).
module.exports = route(["GET"], async (req, res) => {
  ok(res, {
    ok: true,
    mode: serverMode() ? "server" : "local",
    db: process.env.USE_MEMORY_DB === "1" || !!process.env.MONGODB_URI,
    auth: !!process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32,
    ai: !!(process.env.ANTHROPIC_API_KEY || process.env.AI_API_KEY),
    googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  });
});
