"use strict";
const { route, ok } = require("../_lib/http");
const { clearSession } = require("../_lib/auth");
module.exports = route(["POST"], async (req, res) => { clearSession(req, res); ok(res, { loggedOut: true }); });
