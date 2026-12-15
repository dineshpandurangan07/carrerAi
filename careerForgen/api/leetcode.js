"use strict";
// Reads public LeetCode stats through LeetCode's own web GraphQL endpoint. It is unofficial and can change
// or block us at any time, so the app treats failures as "enter your numbers by hand", never as an error.
const { route, ok, HttpError } = require("./_lib/http");
const { requireUser, rateLimit } = require("./_lib/auth");
const USER_RE = /^[A-Za-z0-9_-]{3,30}$/;
const QUERY = "query u($username:String!){matchedUser(username:$username){username submitStatsGlobal{acSubmissionNum{difficulty count}} userCalendar{streak}}}";

module.exports = route(["GET"], async (req, res) => {
  const user = await requireUser(req);
  await rateLimit(user._id, "leetcode", 30, 3600);
  const username = (new URL(req.url, "http://x").searchParams.get("user") || "").trim();
  if (!USER_RE.test(username)) throw new HttpError(400, "VALIDATION", "That doesn't look like a LeetCode username.", "lc.user");
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 9000);
  let json;
  try {
    const r = await fetch("https://leetcode.com/graphql", {
      method: "POST", signal: ctl.signal,
      headers: { "Content-Type": "application/json", Referer: "https://leetcode.com", "User-Agent": "Mozilla/5.0 (compatible; careerforge-ai)" },
      body: JSON.stringify({ query: QUERY, variables: { username } }),
    });
    if (!r.ok) throw new Error("status " + r.status);
    json = await r.json();
  } catch (e) {
    throw new HttpError(502, "LEETCODE_UNREACHABLE", "Couldn't read LeetCode automatically right now. Your own numbers will be used.");
  } finally { clearTimeout(t); }
  const m = json && json.data && json.data.matchedUser;
  if (!m) throw new HttpError(404, "LEETCODE_NOT_FOUND", "We couldn't find that LeetCode user. Check the username.", "lc.user");
  const by = Object.fromEntries((m.submitStatsGlobal.acSubmissionNum || []).map((x) => [x.difficulty, x.count]));
  ok(res, { username: m.username, easy: by.Easy || 0, medium: by.Medium || 0, hard: by.Hard || 0, streak: (m.userCalendar && m.userCalendar.streak) || 0 });
});
