"use strict";
// Run with:  npm test      (uses the in-memory database; GitHub test needs internet)
process.env.USE_MEMORY_DB = "1";
process.env.JWT_SECRET = "test-secret-test-secret-test-secret-123456";
delete process.env.ANTHROPIC_API_KEY; delete process.env.AI_API_KEY; delete process.env.GOOGLE_CLIENT_ID;
const test = require("node:test");
const assert = require("node:assert");
const server = require("../dev-server");

let base, cookie = "";
test.before(async () => { await new Promise((r) => server.listen(0, r)); base = "http://localhost:" + server.address().port; });
test.after(() => server.close());

async function call(path, { method = "GET", body, headers = {} } = {}) {
  const r = await fetch(base + path, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
  return { status: r.status, json: await r.json().catch(() => null) };
}

test("health reports what is configured, never secrets", async () => {
  const r = await call("/api/health");
  assert.equal(r.status, 200); assert.equal(r.json.data.ai, false); assert.equal(r.json.data.googleClientId, "");
  assert.ok(!JSON.stringify(r.json).includes("test-secret"));
});
test("register validates input", async () => {
  assert.equal((await call("/api/auth/register", { method: "POST", body: { name: "A", email: "x", password: "1" } })).status, 400);
  assert.equal((await call("/api/auth/register", { method: "POST", body: { name: "Asha K", email: "asha@college.edu", password: "alllowercase" } })).json.field, "a_pw");
});
test("register, session, state round trip", async () => {
  const reg = await call("/api/auth/register", { method: "POST", body: { name: "Asha K", email: "Asha@College.edu", password: "Forge2026x" } });
  assert.equal(reg.status, 201); assert.equal(reg.json.data.user.email, "asha@college.edu");
  assert.ok(!JSON.stringify(reg.json).includes("passwordHash"));
  const me = await call("/api/auth/me"); assert.equal(me.status, 200);
  const put = await call("/api/state", { method: "PUT", body: { state: { role: "devops", levels: { Linux: 3 }, evil: { x: 1 }, connect: { gh: { user: "a" } } } } });
  assert.equal(put.status, 200);
  const got = await call("/api/state"); assert.equal(got.json.data.state.role, "devops"); assert.equal(got.json.data.state.evil, undefined);
  assert.equal((await call("/api/state", { method: "PUT", body: { state: { role: 5 } } })).status, 400);
});
test("duplicate email is rejected", async () => {
  const r = await call("/api/auth/register", { method: "POST", body: { name: "Asha K", email: "asha@college.edu", password: "Forge2026x" } });
  assert.equal(r.status, 409);
});
test("cross-origin writes are blocked", async () => {
  const r = await call("/api/state", { method: "PUT", body: { state: {} }, headers: { Origin: "https://evil.example" } });
  assert.equal(r.status, 403);
});
test("logout ends the session", async () => {
  await call("/api/auth/logout", { method: "POST", body: {} });
  cookie = "";
  assert.equal((await call("/api/auth/me")).status, 401);
  assert.equal((await call("/api/state")).status, 401);
});
test("login: wrong password, then lockout after 5 failures, generic message", async () => {
  cookie = "";
  for (let i = 0; i < 5; i++) {
    const r = await call("/api/auth/login", { method: "POST", body: { email: "asha@college.edu", password: "Wrong1234" } });
    assert.equal(r.status, 401); assert.equal(r.json.message, "The email or password is incorrect.");
  }
  const locked = await call("/api/auth/login", { method: "POST", body: { email: "asha@college.edu", password: "Forge2026x" } });
  assert.equal(locked.status, 429);
  const unknown = await call("/api/auth/login", { method: "POST", body: { email: "nobody@college.edu", password: "Wrong1234" } });
  assert.equal(unknown.json.message, "The email or password is incorrect.");
});
test("AI and Google fail clearly when not configured", async () => {
  const g = await call("/api/auth/google", { method: "POST", body: { accessToken: "x".repeat(40) } });
  assert.equal(g.status, 503); assert.equal(g.json.errorCode, "GOOGLE_NOT_CONFIGURED");
  const a = await call("/api/ai", { method: "POST", body: { messages: [{ role: "user", content: "hi" }] } });
  assert.equal(a.status, 503); assert.equal(a.json.errorCode, "AI_UNAVAILABLE");
});
test("GitHub endpoint needs sign-in and rejects bad names", async () => {
  cookie = "";
  assert.equal((await call("/api/github?user=octocat")).status, 401);
  await call("/api/auth/register", { method: "POST", body: { name: "Ravi P", email: "ravi@college.edu", password: "Forge2026x" } });
  assert.equal((await call("/api/github?user=bad..name!")).status, 400);
  assert.equal((await call("/api/github?user=ok&repo=../../etc")).status, 400);
});
test("GitHub endpoint reads real data (skipped offline)", async (t) => {
  const r = await call("/api/github?user=dineshpandurangan07&repo=careerForgen");
  if (r.status === 502 || r.status === 429) return t.skip("GitHub unreachable or rate limited: " + r.json.errorCode);
  assert.ok([200, 404].includes(r.status)); 
  if (r.status === 200) { assert.equal(r.json.data.login.toLowerCase(), "dineshpandurangan07"); assert.equal(typeof r.json.data.repos, "number"); }
});
