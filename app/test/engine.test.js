'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { runAccount, runAll } = require('../lib/engine');
const { templateFor, segmentFor } = require('../lib/roles');
const { classifyTitle } = require('../lib/classify');
const { load } = require('../lib/data');

const data = load();
const acct = (key) => data.accounts.find((a) => a.key === key);
const run = (key, opts) => runAccount(acct(key), data, opts);
const person = (r, name) => r.people.find((p) => p.name === name);

test('segments come from employee bands, and missing counts default to mid-market', () => {
  assert.strictEqual(segmentFor({ employees: 140 }).key, 'smb');
  assert.strictEqual(segmentFor({ employees: 900 }).key, 'midmarket');
  assert.strictEqual(segmentFor({ employees: 4200 }).key, 'enterprise');
  assert.strictEqual(segmentFor({ employees: 25000 }).key, 'strategic');
  assert.strictEqual(segmentFor({ employees: null }).source, 'default');
  assert.strictEqual(segmentFor({ employees: 4200, segment: 'SMB' }).key, 'smb'); // CRM field wins
});

test('slate size follows the segment: 5 / 6 / 7 / 9 for new logo', () => {
  const size = (n) => templateFor({ employees: n, motion: 'New logo' }).seats.length;
  assert.deepStrictEqual([size(100), size(500), size(5000), size(20000)], [5, 6, 7, 9]);
});

test('motion adjusts the template', () => {
  const expand = templateFor({ employees: 1800, motion: 'Expansion' });
  assert.ok(expand.seats.some((s) => s.second && s.role === 'champion'));
  assert.strictEqual(expand.seats.find((s) => s.role === 'procurement').required, false);
  const rescue = templateFor({ employees: 3100, motion: 'Renewal risk' });
  assert.strictEqual(rescue.seats.find((s) => s.role === 'technical_evaluator').required, false);
  const ai = templateFor({ employees: 4200, motion: 'New logo' }, { aiDeal: true });
  assert.ok(ai.seats.some((s) => s.role === 'legal'));
});

test('titles classify into roles', () => {
  assert.strictEqual(classifyTitle('Procurement Manager').role, 'procurement');
  assert.strictEqual(classifyTitle('CFO').role, 'economic_buyer');
  assert.strictEqual(classifyTitle('Chief Information Officer').role, 'executive_sponsor');
  assert.strictEqual(classifyTitle('IT Director').role, 'technical_evaluator');
  assert.strictEqual(classifyTitle('Director, Field Operations').role, 'champion');
  assert.strictEqual(classifyTitle('').role, null);
});

test('Keystone: enterprise new logo, 88 on four roles drops to 50 on seven seats', () => {
  const r = run('GTM-0024');
  assert.strictEqual(r.segment.key, 'enterprise');
  assert.strictEqual(r.slate.length, 7);
  assert.strictEqual(r.readiness.legacy_four_roles, 88);
  assert.strictEqual(r.readiness.template, 50);
  assert.strictEqual(r.slate[0].person, person(r, 'Luis Ortega').id);       // warm champion first
  const renee = r.slate.find((s) => s.person === person(r, 'Renee Albright').id);
  assert.strictEqual(renee.state, 'reach_out');
  assert.match(renee.path, /Intro via Luis Ortega/);
  assert.deepStrictEqual(r.slate.filter((s) => s.state === 'gap').map((s) => s.role), ['end_user_lead', 'procurement', 'security_risk']);
});

test('Northstar: hot account, wrong people; opted-out contact is never suggested', () => {
  const r = run('GTM-0001');
  assert.strictEqual(r.readiness.legacy_four_roles, 38);
  assert.strictEqual(r.readiness.template, 21);
  assert.strictEqual(r.readiness.gaps, 5);
  const morgan = person(r, 'Morgan Ellis');
  assert.strictEqual(morgan.blocked, 'Opted out of email');
  assert.ok(!r.slate.some((s) => s.person === morgan.id));
});

test('Cobalt: an unmatched call speaker is merged but must be confirmed, and capped at 60', () => {
  const r = run('GTM-0003');
  const chris = person(r, 'Chris Moreno');
  assert.strictEqual(chris.identity, 'unverified');
  assert.ok(chris.sources.includes('call'));
  assert.ok(chris.score <= 60);
  assert.strictEqual(r.slate.find((s) => s.person === chris.id).state, 'confirm');
});

test('Juniper Ridge: the new CIO is discovered from public news even though she is not in CRM', () => {
  const r = run('GTM-0002');
  const priya = person(r, 'Priya Nandakumar');
  assert.ok(priya, 'new exec discovered');
  assert.deepStrictEqual(priya.sources, ['public']);
  assert.strictEqual(priya.role, 'executive_sponsor');
  assert.strictEqual(priya.factors.timing, 1);
  assert.ok(!priya.channels.includes('email'));
  assert.ok(priya.on_slate);
});

test('Pacific Crest: a contact with no CRM role is classified from the title', () => {
  const ana = person(run('GTM-0011'), 'Ana Ruiz');
  assert.strictEqual(ana.role, 'procurement');
  assert.strictEqual(ana.role_basis, 'title');
});

test('Quarry & Pine: an incomplete record is shown as blocked, not ranked', () => {
  const pat = person(run('GTM-0007'), 'Pat Quinn');
  assert.match(pat.blocked, /incomplete/);
  assert.strictEqual(pat.score, null);
});

test('Meridian: in a renewal rescue, a champion silent past 30 days is not warm', () => {
  const r = run('GTM-0012');
  assert.strictEqual(r.motion, 'rescue');
  const hannah = r.slate.find((s) => s.person === person(r, 'Hannah Cole').id);
  assert.strictEqual(hannah.state, 'reach_out');
  assert.match(hannah.path, /Re-engage now: silent 47 days/);
  assert.ok(!r.who.some((w) => /Intro via Hannah/.test(w.path || '')), 'no intros through a silent champion');
});

test('eligibility: duplicate emails merge, shared inboxes and bounced emails are suppressed', () => {
  const k = run('GTM-0024');
  assert.strictEqual(k.eligibility.duplicates.length, 1);
  assert.strictEqual(k.eligibility.duplicates[0].kept, 'Luis Ortega');
  assert.ok(k.eligibility.suppressed.some((x) => x.name === 'Service Desk' && /Shared inbox/.test(x.reason)));
  const pc = run('GTM-0011');
  assert.ok(pc.eligibility.suppressed.some((x) => x.name === 'Mark Dunn' && x.reason === 'Email bounced'));
});

test('WHO: up to four people; connectors fill in when fewer seats are filled', () => {
  assert.strictEqual(run('GTM-0024').who.length, 4);
  const j = run('GTM-0002');
  assert.ok(j.who.length <= 4);
  const elena = j.who.find((w) => w.person === person(j, 'Elena Rossi').id);
  assert.strictEqual(elena.state, 'connector');
  assert.ok(j.who.some((w) => /Intro via Elena Rossi/.test(w.path || '')), 'matches Account Focus: ask Elena for the intro');
  assert.strictEqual(run('GTM-0007').who.length, 0);
});

test('validator: every kept claim cites known evidence; the uncited draft about Renee is removed', () => {
  const all = runAll(data);
  const removed = all.audit.filter((e) => e.event === 'CLAIM_REMOVED');
  assert.strictEqual(removed.length, 1);
  assert.match(removed[0].detail, /Renee Albright/);
  for (const a of all.accounts) {
    const known = new Set(data.contacts.filter((c) => c.account === a.account.key).map((c) => 'SFDC-' + c.id)
      .concat(data.signals.filter((s) => s.account === a.account.key).map((s) => s.ref)));
    for (const p of a.people) for (const c of p.why_claims) {
      assert.ok(c.refs.length > 0, `${p.name}: claim without evidence`);
      c.refs.forEach((ref) => assert.ok(known.has(ref), `${p.name}: unknown evidence ${ref}`));
    }
  }
  const dana = run('GTM-0024').people.find((p) => p.name === 'Dana Whitfield');
  assert.ok(dana.why_claims.some((c) => /12% service-cost program/.test(c.text)), 'a cited draft is kept');
});

test('WHERE comes from Account Focus: today\'s five picks and their why-now', () => {
  const all = runAll(data);
  assert.deepStrictEqual(all.picks, ['GTM-0024', 'GTM-0011', 'GTM-0012', 'GTM-0001', 'GTM-0002']);
  const k = all.accounts.find((a) => a.account.key === 'GTM-0024');
  assert.strictEqual(k.where.rank, 1);
  assert.ok(k.where.refs.length > 0);
});

test('guardrails across the whole book: no blocked person on any slate; deterministic output', () => {
  const a = runAll(data), b = runAll(data);
  assert.deepStrictEqual(a, b);
  for (const r of a.accounts) {
    for (const s of r.slate) {
      if (!s.person) continue;
      const p = r.people.find((x) => x.id === s.person);
      assert.ok(!p.blocked, `${p.name} is blocked but on the slate`);
    }
    for (const p of r.people) if (p.score != null) assert.ok(p.score >= 0 && p.score <= 100);
  }
});
