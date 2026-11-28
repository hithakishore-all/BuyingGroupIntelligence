'use strict';
// Print one account's buying group in the terminal:  npm run slate -- GTM-0024   (add --ai for an AI-feature deal)
const { runAccount } = require('../lib/engine');
const { load } = require('../lib/data');

const args = process.argv.slice(2);
const key = args.find((a) => !a.startsWith('--')) || 'GTM-0024';
const data = load();
const account = data.accounts.find((a) => a.key === key || a.name.toLowerCase().startsWith(key.toLowerCase()));
if (!account) { console.error('No account matches', key); process.exit(1); }
const r = runAccount(account, data, { aiDeal: args.includes('--ai') });
const label = { keep_warm: 'keep warm', reach_out: 'reach out', confirm: 'confirm first', gap: 'GAP', connector: 'connector' };

console.log(`\n${r.account.name} · ${r.segment.label} · ${r.account.motion} · ${r.slate.length}-seat slate`);
console.log(`Readiness ${r.readiness.template} on the template (was ${r.readiness.legacy_four_roles} on 4 fixed roles)\n`);
for (const s of r.slate) {
  const p = r.people.find((x) => x.id === s.person);
  const who = p ? `${p.name}, ${p.title || 'no title'} [${p.score}]` : `look for: ${s.look_for}`;
  console.log(`${String(s.order).padStart(2)}. ${s.role.padEnd(20)} ${label[s.state].padEnd(13)} ${who}${s.path ? '  → ' + s.path : ''}`);
}
console.log('\nWho to reach first:');
for (const w of r.who) {
  const p = r.people.find((x) => x.id === w.person);
  console.log(`  ${w.rank}. ${p.name} (${p.role_label}) · ${w.state.replace('_', ' ')}${w.path ? ' · ' + w.path : ''}`);
}
const blocked = r.people.filter((p) => p.blocked);
if (blocked.length) console.log('\nNot suggested: ' + blocked.map((p) => `${p.name} (${p.blocked})`).join('; '));
console.log('');
