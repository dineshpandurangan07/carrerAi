"use strict";
// Reads REAL public GitHub data for a username (and optionally one repository).
const { route, ok, HttpError } = require("./_lib/http");
const { requireUser, rateLimit } = require("./_lib/auth");

const USER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;
const cache = global.__cfGh || (global.__cfGh = new Map());

async function gh(path) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 9000);
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "careerforge-ai", "X-GitHub-Api-Version": "2022-11-28" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = "Bearer " + process.env.GITHUB_TOKEN;
  try {
    const r = await fetch((process.env.GITHUB_API_BASE || "https://api.github.com") + path, { headers, signal: ctl.signal });
    if (r.status === 404) return null;
    if (r.status === 403 || r.status === 429) {
      throw new HttpError(429, "GITHUB_RATE_LIMIT", "GitHub is limiting requests right now. Try again in a few minutes.");
    }
    if (!r.ok) throw new HttpError(502, "GITHUB_ERROR", "GitHub didn't respond properly. Try again in a moment.");
    return await r.json();
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(502, "GITHUB_UNREACHABLE", "Couldn't reach GitHub just now. Try again in a moment.");
  } finally { clearTimeout(t); }
}

module.exports = route(["GET"], async (req, res) => {
  const user = await requireUser(req);
  await rateLimit(user._id, "github", 30, 3600);
  const url = new URL(req.url, "http://x");
  const login = (url.searchParams.get("user") || "").trim();
  const repoName = (url.searchParams.get("repo") || "").trim();
  if (!USER_RE.test(login)) throw new HttpError(400, "VALIDATION", "That doesn't look like a GitHub username.", "gh.user");
  if (repoName && !REPO_RE.test(repoName)) throw new HttpError(400, "VALIDATION", "That doesn't look like a repository name.", "gh.user");

  const key = `${login.toLowerCase()}/${repoName.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 5 * 60 * 1000) return ok(res, hit.data);

  const profile = await gh(`/users/${login}`);
  if (!profile) throw new HttpError(404, "GITHUB_NOT_FOUND", "We couldn't find that GitHub user. Check the link and try again.", "gh.user");
  const [repos, ev1, ev2, ev3, repo] = await Promise.all([
    gh(`/users/${login}/repos?per_page=100&sort=pushed&type=owner`),
    gh(`/users/${login}/events/public?per_page=100&page=1`).catch(() => null),
    gh(`/users/${login}/events/public?per_page=100&page=2`).catch(() => null),
    gh(`/users/${login}/events/public?per_page=100&page=3`).catch(() => null),
    repoName ? gh(`/repos/${login}/${repoName}`) : Promise.resolve(null),
  ]);
  const own = (repos || []).filter((r) => !r.fork);
  const stars = own.reduce((a, r) => a + (r.stargazers_count || 0), 0);
  const tally = {};
  for (const r of own) if (r.language) tally[r.language] = (tally[r.language] || 0) + 1;
  const langs = Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k);
  const since = Date.now() - 90 * 24 * 3600 * 1000;
  let commits = 0;
  for (const e of [...(ev1 || []), ...(ev2 || []), ...(ev3 || [])]) {
    if (e.type === "PushEvent" && new Date(e.created_at).getTime() >= since) commits += (e.payload && (e.payload.size || (e.payload.commits || []).length)) || 0;
  }
  const data = {
    login: profile.login, name: profile.name || profile.login, avatar: profile.avatar_url, followers: profile.followers,
    repos: profile.public_repos > 100 ? profile.public_repos : own.length,
    stars, commits, langs,
    repo: repo ? { name: repo.name, description: repo.description || "", stars: repo.stargazers_count, forks: repo.forks_count, language: repo.language || "", pushedAt: repo.pushed_at, url: repo.html_url } : null,
    repoFound: repoName ? !!repo : null,
  };
  cache.set(key, { at: Date.now(), data });
  ok(res, data);
});
