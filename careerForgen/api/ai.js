"use strict";
// Server-side AI for the career coach, personal guide and AI-built roles. The API key never reaches the browser.
const { route, ok, HttpError } = require("./_lib/http");
const { requireUser, rateLimit } = require("./_lib/auth");

const SYSTEM = "You are CareerForge Coach, a friendly, honest career mentor inside a student career-readiness app used mainly by college students in India. Only help with careers, skills, learning paths, projects, coding practice, resumes, interviews, LinkedIn, GitHub, LeetCode and job search; politely redirect anything else. Never promise jobs, salaries or outcomes, and never invent statistics, company facts or links.";

function merge(messages) {
  const out = [];
  for (const m of messages) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string" || !m.content.trim()) throw new HttpError(400, "VALIDATION", "Invalid message.");
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.content += "\n\n" + m.content; else out.push({ role: m.role, content: m.content });
  }
  if (!out.length || out[0].role !== "user" || out[out.length - 1].role !== "user") throw new HttpError(400, "VALIDATION", "Invalid conversation.");
  return out;
}

module.exports = route(["POST"], async (req, res, body) => {
  const key = process.env.ANTHROPIC_API_KEY || process.env.AI_API_KEY;
  if (!key) throw new HttpError(503, "AI_UNAVAILABLE", "The AI coach isn't set up yet. Add ANTHROPIC_API_KEY in the server settings.");
  const user = await requireUser(req);
  await rateLimit(user._id, "ai", 40, 3600);
  const messages = Array.isArray(body.messages) ? body.messages.slice(-14) : [];
  if (!messages.length) throw new HttpError(400, "VALIDATION", "Missing messages.");
  if (messages.some((m) => typeof m.content === "string" && m.content.length > 14000)) throw new HttpError(400, "VALIDATION", "That message is too long.");
  const wantJson = body.json === true;
  const msgs = merge(messages);
  if (wantJson) msgs[msgs.length - 1].content += "\n\nReply with ONLY the JSON object. No code fences, no commentary.";

  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 26000);
  let r;
  try {
    r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal: ctl.signal,
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: process.env.AI_MODEL || "claude-sonnet-5-5", max_tokens: wantJson ? 900 : 1400, system: SYSTEM, messages: msgs }),
    });
  } catch (e) {
    throw new HttpError(504, "AI_TIMEOUT", "The coach took too long to answer. Please try again.");
  } finally { clearTimeout(t); }
  if (r.status === 429) throw new HttpError(429, "RATE_LIMITED", "The coach is busy right now. Please try again shortly.");
  if (!r.ok) { console.error("AI error", r.status, await r.text().catch(() => "")); throw new HttpError(502, "AI_ERROR", "The coach couldn't answer just now. Please try again."); }
  const data = await r.json();
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();
  if (!wantJson) return ok(res, { text });
  try {
    const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
    return ok(res, { text, json: JSON.parse(cleaned.slice(cleaned.indexOf("{"), cleaned.lastIndexOf("}") + 1)) });
  } catch { throw new HttpError(502, "AI_BAD_JSON", "The coach's answer couldn't be read. Please try again."); }
});
