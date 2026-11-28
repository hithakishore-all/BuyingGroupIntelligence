#!/usr/bin/env node
'use strict';
// Creates or refreshes everything in Postgres, then builds the first run:
//   postgres/01_schema.sql, 02_views.sql, 03_seed.sql, then the engine.
//   npm run db:setup                    as the database owner (BGI_ADMIN_DATABASE_URL, else DATABASE_URL)
//   npm run db:setup -- --app-role      also creates the least-privilege login bgi_app (postgres/04_app_role.sql)
// Safe to re-run: inputs are reloaded, earlier runs and decisions are kept (seed decisions are reset).
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const fs = require('fs');
const path = require('path');
const { createPool } = require('../lib/db');
const engine = require('./run-engine');

const DIR = path.join(__dirname, '..', '..', 'postgres');
async function main() {
  const url = process.env.BGI_ADMIN_DATABASE_URL || process.env.DATABASE_URL;
  const files = ['01_schema.sql', '02_views.sql', '03_seed.sql'].concat(process.argv.includes('--app-role') ? ['04_app_role.sql'] : []);
  const db = createPool(url);
  try {
    for (const f of files) {
      await db.query(fs.readFileSync(path.join(DIR, f), 'utf8'));
      console.log('ran postgres/' + f);
    }
  } finally { await db.end(); }
  await engine.main(url);
  if (process.argv.includes('--app-role')) console.log('Next: set the app login password yourself:  psql "<owner connection string>" -c "\\password bgi_app"');
}
main().catch((e) => { console.error('Setup failed: ' + e.message + '\nSee docs/TROUBLESHOOTING.md#postgres'); process.exit(1); });
