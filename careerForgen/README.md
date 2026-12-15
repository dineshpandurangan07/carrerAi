# CareerForge AI

Career readiness, skill-gap analysis and guidance for students. Sign in (email or Google), connect GitHub / LeetCode / LinkedIn, pick a target role, and get a readiness score, roadmap, personal guide, profile review, job matches and an AI career coach.

**Stack:** static front end (`public/`) + Vercel serverless API (`api/`) + MongoDB Atlas. No build step.

```
public/            index.html, app.css, app.js, assets/girl.webp   (the whole front end)
api/               serverless functions (Vercel runs each file as /api/...)
  auth/            register, login, logout, me, google
  state.js         saves/loads each student's workspace
  github.js        reads real public GitHub data
  leetcode.js      reads public LeetCode stats (unofficial endpoint)
  ai.js            coach, personal guide, AI-built roles (key stays on the server)
  health.js        tells the browser what is configured (no secrets)
  _lib/            database, auth, HTTP helpers
tests/api.test.js  backend tests (npm test)
dev-server.js      local server that runs the same code as Vercel
vercel.json        output folder, security headers
```

## 1. Push to your GitHub repo

```bash
cd careerForgen
git init
git add .
git commit -m "CareerForge AI: frontend + serverless backend"
git branch -M main
git remote add origin https://github.com/dineshpandurangan07/careerForgen.git
git push -u origin main
```
If the repo already has files (a README, for example), run `git pull origin main --allow-unrelated-histories` before the push.

## 2. MongoDB Atlas (free)
1. Create a free cluster at cloud.mongodb.com.
2. **Database Access** > add a user with a password.
3. **Network Access** > add `0.0.0.0/0` (Vercel's addresses change, so it can't be pinned).
4. **Connect > Drivers** > copy the connection string. Replace `<password>`. That is `MONGODB_URI`.

## 3. Google sign-in ("Continue with Google" account chooser)
1. console.cloud.google.com > create a project > **APIs & Services > OAuth consent screen** (External). While it says *Testing*, add your Gmail addresses under **Test users**.
2. **Credentials > Create credentials > OAuth client ID > Web application**.
3. Under **Authorized JavaScript origins** add `https://YOUR-APP.vercel.app` (your real Vercel URL) and `http://localhost:3000`. No redirect URI is needed.
4. Copy the **Client ID**. That is `GOOGLE_CLIENT_ID`. No client secret is used.

The button opens Google's real account chooser and lists the Google accounts signed in on the device. The server then asks Google to confirm the token, checks it was issued for your client ID, and requires a verified email.

## 4. Deploy on Vercel
1. vercel.com > **Add New > Project** > import `careerForgen`.
2. Framework preset **Other**. Leave build command empty. Output directory `public` (already in `vercel.json`).
3. **Environment Variables** (Settings > Environment Variables), then redeploy:

| Name | Value |
|---|---|
| `MONGODB_URI` | from step 2 |
| `MONGODB_DB` | `careerforge` |
| `JWT_SECRET` | 32+ random characters: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `GOOGLE_CLIENT_ID` | from step 3 |
| `ANTHROPIC_API_KEY` | from console.anthropic.com (optional; without it the built-in guides are used) |
| `AI_MODEL` | `claude-sonnet-5-5` (optional) |
| `GITHUB_TOKEN` | **recommended**: a fine-grained token with no permissions (public data only). Without it GitHub allows only 60 requests/hour per IP, and Vercel's IPs are shared, so lookups will often fail. |

4. Open `https://YOUR-APP.vercel.app/api/health`. You should see `"db":true,"auth":true,"ai":true` and your Google client ID.

## 5. Run locally
```bash
npm install
npm run dev:memory     # in-memory database, nothing to set up (data is lost on restart)
# or: cp .env.example .env, fill it in, then: npm run dev
npm test
```
Open http://localhost:3000.

## How the pieces connect
- Sign-in sets an httpOnly, SameSite cookie (7 days). Passwords are hashed with bcrypt. After 5 wrong passwords an account locks for 30 seconds. State-changing calls must come from your own origin.
- Everything a student does is saved to MongoDB (`/api/state`) after a short delay, so it follows them to any device.
- Connect screen: paste a GitHub **profile or repository** link. The owner is read from it, and the server fetches real repos, stars, languages, and the last 90 days of commits. If it is a repo link, that repo is shown as the featured project. The same applies to LeetCode.
- The AI key never reaches the browser. Each student is limited to 40 AI calls per hour.

## Honest limits
- **Password reset and email verification** need an email service (SMTP). They are not built; the reset screen says so. Google accounts are verified by Google.
- **LinkedIn** has no open profile API and scraping it breaks its rules, so it uses the checklist the student ticks.
- **LeetCode** uses an unofficial endpoint that can change. If it fails, the student's own numbers are used.
- **AI answers** arrive all at once (not word by word).
- The recruiter, placement-officer and admin portals (Angular) and the NestJS service from the original plan are **not included**. This repo is the student app with a real backend.
- Job listings and salaries are demo data.

## Troubleshooting
| You see | Fix |
|---|---|
| "Google sign-in isn't set up" | add `GOOGLE_CLIENT_ID`, redeploy |
| Google popup says *origin_mismatch* | add your exact Vercel URL to **Authorized JavaScript origins** (preview URLs need adding too) |
| Google says the app isn't verified / access blocked | add your Gmail under OAuth consent screen > Test users |
| "The database isn't set up" / "Couldn't reach the database" | check `MONGODB_URI` and Atlas Network Access |
| "GitHub is limiting requests" | add `GITHUB_TOKEN` |
| "Sign-in isn't set up yet" | `JWT_SECRET` missing or under 32 characters |
