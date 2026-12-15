"use strict";
// Saves and loads the signed-in student's whole workspace (skills, projects, target role, guides, chat...).
const { route, ok, HttpError } = require("./_lib/http");
const { getDb } = require("./_lib/db");
const { requireUser } = require("./_lib/auth");

const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const SHAPE = { role: "string", view: "string", targetSet: "boolean", customRoles: "object", guides: "object", levels: "object", projects: "array", prof: "object", weights: "object", done: "object", saved: "array", applied: "object", chat: "array", connect: "object" };
const FORBIDDEN = new Set(["__proto__", "constructor", "prototype"]);

function clean(v, depth = 0) {
  if (depth > 8) throw new HttpError(400, "VALIDATION", "That data is nested too deeply.");
  if (Array.isArray(v)) { if (v.length > 500) throw new HttpError(400, "VALIDATION", "That list is too long."); return v.map((x) => clean(x, depth + 1)); }
  if (isObj(v)) {
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      if (FORBIDDEN.has(k) || k.startsWith("$") || k.includes(".") && depth === 0) continue;
      out[k.replace(/\./g, "_")] = clean(x, depth + 1);
    }
    return out;
  }
  if (typeof v === "string") return v.slice(0, 20000);
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "boolean" || v === null) return v;
  return null;
}

module.exports = route(["GET", "PUT"], async (req, res, body) => {
  const user = await requireUser(req);
  const db = await getDb();
  const states = db.collection("states");
  if (req.method === "GET") {
    const st = await states.findOne({ _id: user._id });
    return ok(res, { state: st ? st.state : null });
  }
  const incoming = body && body.state;
  if (!isObj(incoming)) throw new HttpError(400, "VALIDATION", "Missing state.");
  const state = {};
  for (const [key, type] of Object.entries(SHAPE)) {
    if (!(key in incoming)) continue;
    const v = incoming[key];
    const okType = type === "array" ? Array.isArray(v) : type === "object" ? isObj(v) : typeof v === type;
    if (!okType) throw new HttpError(400, "VALIDATION", `"${key}" has the wrong type.`);
    state[key] = clean(v);
  }
  if (JSON.stringify(state).length > 250 * 1024) throw new HttpError(413, "TOO_LARGE", "Your saved data is too large.");
  await states.updateOne({ _id: user._id }, { $set: { state, updatedAt: new Date() } }, { upsert: true });
  ok(res, { saved: true });
});
