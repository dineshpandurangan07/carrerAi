"use strict";
// Tiny in-memory stand-in for MongoDB, used ONLY for local development and tests (USE_MEMORY_DB=1).
// Supports just the operations the app uses. Data is lost on restart.
const stores = global.__cfMem || (global.__cfMem = {});
const matches = (doc, q) => Object.entries(q).every(([k, v]) => doc[k] === v);
function collection(name) {
  const rows = stores[name] || (stores[name] = []);
  return {
    async createIndex() {},
    async findOne(q) { const d = rows.find((r) => matches(r, q)); return d ? structuredClone(d) : null; },
    async insertOne(doc) {
      if (name === "users" && rows.some((r) => r.email === doc.email)) { const e = new Error("duplicate"); e.code = 11000; throw e; }
      rows.push(structuredClone(doc)); return { insertedId: doc._id };
    },
    async updateOne(q, update, opts = {}) {
      let d = rows.find((r) => matches(r, q));
      if (!d) {
        if (!opts.upsert) return { matchedCount: 0 };
        d = { ...q, ...structuredClone(update.$setOnInsert || {}) }; rows.push(d);
      }
      Object.assign(d, structuredClone(update.$set || {}));
      for (const [k, v] of Object.entries(update.$inc || {})) d[k] = (d[k] || 0) + v;
      for (const k of Object.keys(update.$unset || {})) delete d[k];
      return { matchedCount: 1 };
    },
  };
}
module.exports = { collection };
