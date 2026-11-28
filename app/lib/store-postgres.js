'use strict';
// Live store: reads the latest run from Postgres and writes seller decisions, hand-offs and audit events back.
// Logs in with DATABASE_URL, ideally as the least-privilege role bgi_app (postgres/04_app_role.sql).
// Runs are built by scripts/run-engine.js (npm run engine), with the same engine as offline mode.
const { createPool } = require('./db');

function createPostgresStore(cfg) {
  const db = createPool(cfg.database.url);
  const iso = (d) => new Date(d).toISOString().replace(/\.\d+Z$/, 'Z');
  let cache = null, cachedAt = 0;
  return {
    mode: 'live',
    async getRun() {
      if (cache && Date.now() - cachedAt < 60000) return cache;
      const { rows } = await db.query('SELECT payload FROM bgi.run ORDER BY run_id DESC LIMIT 1');
      if (!rows.length) throw Object.assign(new Error('No run yet. Build one with: cd app && npm run engine'), { status: 503 });
      cache = rows[0].payload; cachedAt = Date.now();
      return cache;
    },
    async listDecisions() {
      const { rows } = await db.query('SELECT account_key, person_id, decision, reason, actor, via, at FROM bgi.decision ORDER BY at, seq');
      return rows.map((r) => ({ account: r.account_key, person: r.person_id, decision: r.decision, reason: r.reason, actor: r.actor, via: r.via, at: iso(r.at) }));
    },
    async addDecision(d) {
      await db.query('INSERT INTO bgi.decision (account_key, person_id, decision, reason, actor, via, at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [d.account, d.person || null, d.decision, d.reason || null, d.actor, d.via, d.at]);
      return d;
    },
    async listAudit() {
      const { rows } = await db.query('SELECT at, actor, event, level, detail FROM bgi.audit ORDER BY at DESC, id DESC LIMIT 200');
      return rows.map((r) => ({ at: iso(r.at), actor: r.actor, event: r.event, level: r.level || undefined, detail: r.detail }));
    },
    async addAudit(e) {
      await db.query('INSERT INTO bgi.audit (at, actor, event, level, detail) VALUES ($1, $2, $3, $4, $5)', [e.at, e.actor, e.event, e.level || null, e.detail]);
      return e;
    },
    async addHandoff(h) {
      await db.query('INSERT INTO bgi.handoff (account_key, payload, at) VALUES ($1, $2, $3)', [h.account_key, JSON.stringify(h), h.at]);
      return h;
    },
    now: () => new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    async health() { const { rows } = await db.query('SELECT current_user AS u, current_database() AS d'); return { ok: true, user: rows[0].u, database: rows[0].d }; },
    close() { return db.end(); }
  };
}

module.exports = { createPostgresStore };
