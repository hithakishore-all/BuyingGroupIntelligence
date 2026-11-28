#!/usr/bin/env node
'use strict';
// Builds app/mock/fixtures.json: the offline snapshot (one engine run plus the seed decisions).
// Offline mode, the demo page and the tests all read it, so they match what the engine produces.
//   node scripts/build-fixtures.js           write it
//   node scripts/build-fixtures.js --check   exit 1 if it is out of date
const fs = require('fs');
const path = require('path');
const { runAll } = require('../lib/engine');
const { load } = require('../lib/data');

const data = load();
const out = path.join(__dirname, '..', 'mock', 'fixtures.json');
const text = JSON.stringify({ generated_from: 'data/seed + app/lib/engine.js', run: runAll(data), decisions: data.decisions }, null, 1) + '\n';
if (process.argv.includes('--check')) {
  const same = fs.existsSync(out) && fs.readFileSync(out, 'utf8') === text;
  console.log(same ? 'fixtures.json is up to date' : 'fixtures.json is out of date: run npm run fixtures');
  process.exit(same ? 0 : 1);
}
fs.writeFileSync(out, text);
console.log('wrote', path.relative(process.cwd(), out));
