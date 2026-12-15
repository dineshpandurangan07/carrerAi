"use strict";
const { route, ok, HttpError } = require("../_lib/http");
const { getDb } = require("../_lib/db");
const { currentUser, publicUser } = require("../_lib/auth");
module.exports = route(["GET"], async (req, res) => {
  const user = await currentUser(req);
  if (!user) throw new HttpError(401, "UNAUTHENTICATED", "Please sign in to continue.");
  const db = await getDb();
  const st = await db.collection("states").findOne({ _id: user._id });
  ok(res, { user: publicUser(user), state: st ? st.state : null });
});
