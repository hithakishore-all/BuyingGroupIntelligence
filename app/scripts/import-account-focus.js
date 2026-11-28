'use strict';
// Imports WHERE from Account Focus: today's picks, ranks, scores, action and why-now.
//   node scripts/import-account-focus.js ../../account_focus/app/mock/fixtures.json
const fs = require('fs');
const path = require('path');
const src = process.argv[2];
if (!src) { console.error('usage: node scripts/import-account-focus.js <account_focus/app/mock/fixtures.json>'); process.exit(1); }
const f = JSON.parse(fs.readFileSync(src, 'utf8'));
const out = { as_of: f.as_of, version: f.version, picks: f.brief.picks, accounts: {} };
for (const [k, a] of Object.entries(f.accounts)) {
  out.accounts[k] = {
    rank: a.rank, slot: a.slot, scores: a.scores,
    action: a.action ? { kind: a.action.kind, title: a.action.title } : null,
    why: a.why ? a.why.text : null, refs: a.why ? a.why.refs : [],
  };
}
const dest = path.join(__dirname, '..', '..', 'data', 'base', 'account_focus.json');
fs.writeFileSync(dest, JSON.stringify(out, null, 1) + '\n');
console.log('wrote', path.relative(process.cwd(), dest), Object.keys(out.accounts).length, 'accounts,', out.picks.length, 'picks');
