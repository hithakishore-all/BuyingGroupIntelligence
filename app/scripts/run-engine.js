#!/usr/bin/env node
'use strict';
// Builds a fresh run in Postgres: reads the inputs from schema bgi, runs the engine, writes bgi.run and audit events.
//   npm run engine                      uses BGI_ADMIN_DATABASE_URL, else DATABASE_URL (from app/.env)
// Run it after loading or changing data, or on a schedule (see docs/SETUP_POSTGRES.md, "Run it every weekday").
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const { createPool, loadInputs, writeRun } = require('../lib/db');
const { runAll } = require('../lib/engine');

async function main(url) {
  const db = createPool(url);
  try {
    const data = await loadInputs(db);
    if (!data.accounts.length) throw new Error('No accounts in bgi.account. Load the data first: npm run db:setup');
    const run = runAll(data, { model: 'scripted' });
    const id = await writeRun(db, run);
    const removed = run.audit.filter((e) => e.event === 'CLAIM_REMOVED').length;
    console.log(`Run ${id} written: ${run.accounts.length} accounts, ${run.accounts.reduce((t, a) => t + a.who.length, 0)} recommended, ${removed} claim(s) removed, as of ${run.as_of}.`);
    return id;
  } finally { await db.end(); }
}

if (require.main === module) {
  main(process.env.BGI_ADMIN_DATABASE_URL || process.env.DATABASE_URL).catch((e) => { console.error('Engine run failed: ' + e.message); process.exit(1); });
}
module.exports = { main };
