"use strict";
// Small shared helpers: consistent JSON responses, errors, body parsing, origin checks.
class HttpError extends Error {
  constructor(status, code, message, field) {
    super(message);
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(payload));
}
const ok = (res, data, status = 200) => send(res, status, { success: true, data });

async function readBody(req, limit = 300 * 1024) {
  if (req.body !== undefined && req.body !== null && typeof req.body === "object") return req.body;
  if (typeof req.body === "string" && req.body) {
    try { return JSON.parse(req.body); } catch { throw new HttpError(400, "BAD_JSON", "The request body isn't valid JSON."); }
  }
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new HttpError(413, "TOO_LARGE", "That request is too large.");
    chunks.push(c);
  }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new HttpError(400, "BAD_JSON", "The request body isn't valid JSON."); }
}

// Cheap CSRF defence on top of SameSite=Lax cookies: state-changing calls must come from our own origin.
function checkOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return;
  let host;
  try { host = new URL(origin).host; } catch { throw new HttpError(403, "BAD_ORIGIN", "Request blocked."); }
  const own = req.headers["x-forwarded-host"] || req.headers.host;
  if (host !== own) throw new HttpError(403, "BAD_ORIGIN", "Request blocked.");
}

function route(methods, handler) {
  return async (req, res) => {
    try {
      if (!methods.includes(req.method)) {
        res.setHeader("Allow", methods.join(", "));
        throw new HttpError(405, "METHOD_NOT_ALLOWED", "That method isn't allowed here.");
      }
      let body = {};
      if (req.method !== "GET") {
        checkOrigin(req);
        body = await readBody(req);
      }
      await handler(req, res, body);
    } catch (e) {
      if (e instanceof HttpError) {
        send(res, e.status, { success: false, message: e.message, errorCode: e.code, ...(e.field ? { field: e.field } : {}) });
      } else {
        console.error(e);
        send(res, 500, { success: false, message: "Something went wrong on the server. Please try again.", errorCode: "INTERNAL" });
      }
    }
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const validEmail = (e) => typeof e === "string" && e.length <= 254 && EMAIL_RE.test(e);
const validPassword = (p) => typeof p === "string" && p.length >= 8 && p.length <= 200 && /[A-Za-z]/.test(p) && /\d/.test(p);

module.exports = { HttpError, send, ok, route, readBody, validEmail, validPassword };
