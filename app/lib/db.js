'use strict';
// Postgres helpers shared by the live store and the scripts: connect, read the engine's inputs, write a run.
const { Pool } = require('pg');

function createPool(url) {
  if (!url) throw Object.assign(new Error('No Postgres connection string. Set DATABASE_URL in app/.env (docs/SETUP_POSTGRES.md, step 3).'), { status: 500 });
  return new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 10000, application_name: 'buying-group-intelligence' });
}

// Everything the engine needs, in the same shape as data/seed (see lib/data.js).
async function loadInputs(db) {
  const rows = async (sql) => (await db.query(sql)).rows.map((r) => r.data);
  const config = {};
  for (const r of (await db.query('SELECT k, v FROM bgi.config')).rows) config[r.k] = r.v;
  return {
    config,
    accounts: await rows('SELECT data FROM bgi.account ORDER BY ord, k'),
    contacts: await rows('SELECT data FROM bgi.contact ORDER BY ord, k'),
    signals: await rows('SELECT data FROM bgi.signal ORDER BY ord, k'),
    drafts: await rows('SELECT data FROM bgi.draft ORDER BY ord, k'),
    providers: await rows('SELECT data FROM bgi.provider_record ORDER BY ord, k'),
    accountFocus: (await rows('SELECT data FROM bgi.account_focus ORDER BY loaded_at DESC, id DESC LIMIT 1'))[0] || null,
  };
}

// One run row plus its audit events, in a single transaction.
async function writeRun(db, run) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const r = await client.query('INSERT INTO bgi.run (as_of, version, model, payload) VALUES ($1, $2, $3, $4) RETURNING run_id',
      [run.as_of, run.version, run.model, JSON.stringify(run)]);
    await client.query(`INSERT INTO bgi.audit (at, actor, event, level, detail)
      SELECT now(), e->>'actor', e->>'event', e->>'level', e->>'detail' FROM jsonb_array_elements($1::jsonb) e`, [JSON.stringify(run.audit)]);
    await client.query('COMMIT');
    return r.rows[0].run_id;
  } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
}

module.exports = { createPool, loadInputs, writeRun };
