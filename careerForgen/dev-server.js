"use strict";
// Local development server: serves /public and maps /api/* to the same handlers Vercel runs.
//   npm install && npm run dev:memory      (no database needed)
const http = require("http");
const fs = require("fs");
const path = require("path");

try { // tiny .env loader so you don't need extra packages
  for (const line of fs.readFileSync(path.join(__dirname, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !line.trim().startsWith("#") && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch {}

const PORT = process.env.PORT || 3000;
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon" };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname.startsWith("/api/")) {
    const file = path.join(__dirname, url.pathname.replace(/\/+$/, "") + ".js");
    if (!file.startsWith(path.join(__dirname, "api")) || path.basename(file).startsWith("_") || !fs.existsSync(file)) {
      res.statusCode = 404; res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ success: false, message: "Not found", errorCode: "NOT_FOUND" }));
    }
    try { return require(file)(req, res); }
    catch (e) {
      console.error(e);
      res.statusCode = 500; res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ success: false, message: "Server error. Did you run npm install?", errorCode: "INTERNAL" }));
    }
  }
  let rel = decodeURIComponent(url.pathname);
  if (rel === "/") rel = "/index.html";
  const file = path.join(__dirname, "public", rel);
  if (!file.startsWith(path.join(__dirname, "public")) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; return res.end("Not found"); }
  res.setHeader("Content-Type", MIME[path.extname(file)] || "application/octet-stream");
  fs.createReadStream(file).pipe(res);
});
if (require.main === module) server.listen(PORT, () => console.log(`CareerForge running at http://localhost:${PORT}${process.env.USE_MEMORY_DB === "1" ? "  (in-memory database)" : ""}`));
module.exports = server;
