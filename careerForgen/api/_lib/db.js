"use strict";
const { HttpError } = require("./http");

async function getDb() {
  if (process.env.USE_MEMORY_DB === "1") return require("./memdb");
  if (!process.env.MONGODB_URI) {
    throw new HttpError(503, "DB_NOT_CONFIGURED", "The database isn't set up yet. Add MONGODB_URI in the server settings.");
  }
  if (!global.__cfDb) {
    const { MongoClient } = require("mongodb");
    const client = new MongoClient(process.env.MONGODB_URI, { maxPoolSize: 5, serverSelectionTimeoutMS: 8000 });
    global.__cfDb = client.connect().then(async (c) => {
      const db = c.db(process.env.MONGODB_DB || "careerforge");
      await db.collection("users").createIndex({ email: 1 }, { unique: true });
      await db.collection("usage").createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 });
      return db;
    }).catch((e) => { global.__cfDb = null; throw e; });
  }
  try { return await global.__cfDb; }
  catch (e) {
    console.error("Mongo connection failed:", e.message);
    throw new HttpError(503, "DB_UNAVAILABLE", "Couldn't reach the database. Try again in a moment.");
  }
}
module.exports = { getDb };
