'use strict';
// Seller rules: the acceptance gate, contact decisions, swaps, reasons, and the hand-off.
const test = require('node:test');
const assert = require('node:assert');
const { createService, createMemoryStore } = require('../lib/service');
const fixtures = require('../mock/fixtures.json');
const B = require('../lib/slack-blocks');

const fresh = () => createService(createMemoryStore(fixtures));
const who = { actor: 'Test Seller', via: 'test' };

test('cockpit lists Account Focus picks first, with their gate', async () => {
  const c = await fresh().cockpit();
  assert.deepStrictEqual(c.accounts.slice(0, 5).map((a) => a.key), ['GTM-0024', 'GTM-0011', 'GTM-0012', 'GTM-0001', 'GTM-0002']);
  assert.strictEqual(c.accounts.find((a) => a.key === 'GTM-0024').gate, 'accepted');
  assert.strictEqual(c.accounts.find((a) => a.key === 'GTM-0011').gate, 'awaiting');
  assert.strictEqual(c.accounts.find((a) => a.key === 'GTM-0010').gate, 'not_picked');
});

test('the gate: no buying group until the account is accepted', async () => {
  const svc = fresh();
  const locked = await svc.account('pacific');
  assert.strictEqual(locked.locked, true);
  assert.strictEqual(locked.who, undefined);
  await assert.rejects(svc.decideContact('GTM-0011', '003ORB000000114AAA', Object.assign({ decision: 'selected' }, who)), (e) => e.status === 409);
  await svc.decideAccount('pacific', Object.assign({ decision: 'accepted' }, who));
  const open = await svc.account('GTM-0011');
  assert.strictEqual(open.locked, false);
  assert.ok(open.who.length > 0 && open.who.length <= 4);
});

test('contact decisions: select, reject needs a reason, suppressed people cannot be selected, swap', async () => {
  const svc = fresh();
  const k = await svc.account('keystone');
  const luis = k.who[0].person, sam = k.who[3].person;
  await svc.decideContact('keystone', luis, Object.assign({ decision: 'selected' }, who));
  await assert.rejects(svc.decideContact('keystone', sam, Object.assign({ decision: 'rejected' }, who)), (e) => e.status === 400);
  await svc.decideContact('keystone', sam, Object.assign({ decision: 'rejected', reason: 'Already in touch' }, who));
  const service = k.people.find((p) => p.name === 'Service Desk');
  await assert.rejects(svc.decideContact('keystone', service.id, Object.assign({ decision: 'selected' }, who)), (e) => e.status === 400 && /Shared inbox/.test(e.message));
  await assert.rejects(svc.decideContact('keystone', 'NOPE', Object.assign({ decision: 'selected' }, who)), (e) => e.status === 404);
  const after = await svc.account('keystone');
  assert.deepStrictEqual(after.selected, [luis]);
  assert.strictEqual(after.who[3].decision.reason, 'Already in touch');
  // Swap: Renee out, Marco Bellini (eligible, not recommended) in
  const marco = k.people.find((p) => p.name === 'Marco Bellini');
  assert.ok(marco && !k.who.some((w) => w.person === marco.id));
  const swapped = await svc.decideContact('keystone', k.who[1].person, Object.assign({ decision: 'rejected', reason: 'Swapped', swap_for: marco.id }, who));
  assert.strictEqual(swapped.who.find((w) => w.person === k.who[1].person).decision.reason, 'Swapped');
  assert.ok(swapped.who.some((w) => w.person === marco.id && w.state === 'chosen'));
  assert.deepStrictEqual(swapped.selected.sort(), [luis, marco.id].sort());
});

test('hand-off needs a selection and carries cited reasons', async () => {
  const svc = fresh();
  await assert.rejects(svc.handoff('keystone', who), (e) => e.status === 400);
  const k = await svc.account('keystone');
  await svc.decideContact('keystone', k.who[2].person, Object.assign({ decision: 'selected' }, who));
  const h = await svc.handoff('keystone', who);
  assert.strictEqual(h.contacts.length, 1);
  assert.strictEqual(h.contacts[0].name, 'Dana Whitfield');
  assert.ok(h.contacts[0].reasons.every((r) => r.refs.length > 0));
  assert.ok(h.why_now && h.why_refs.length);
  const log = await svc.audit();
  assert.ok(log.some((e) => e.event === 'HANDOFF_TO_ORBIT'));
});

test('bad input gets clear 4xx errors', async () => {
  const svc = fresh();
  await assert.rejects(svc.account('zzzz'), (e) => e.status === 404);
  await assert.rejects(svc.decideAccount('keystone', { decision: 'maybe' }), (e) => e.status === 400);
  await assert.rejects(svc.decideContact('keystone', 'x', { decision: 'liked' }), (e) => e.status === 400);
});

test('Slack layouts render for a locked and an open account', async () => {
  const svc = fresh();
  const blocks = B.cockpitBlocks(await svc.cockpit());
  assert.ok(blocks.some((b) => b.accessory && b.accessory.action_id === 'bgi_accept'));
  const locked = B.accountBlocks(await svc.account('pacific'));
  assert.ok(JSON.stringify(locked).includes('bgi_accept'));
  const open = B.accountBlocks(await svc.account('keystone'));
  const text = JSON.stringify(open);
  assert.ok(text.includes('bgi_select') && text.includes('bgi_orbit') && text.includes('What is missing'));
  assert.ok(open.length < 50, 'Slack allows at most 50 blocks');
});

test('a provider suggestion is added only by the seller, and the hand-off says where it came from', async () => {
  const svc = fresh();
  await assert.rejects(svc.decideContact('GTM-0002', 'PRV-lusha-fiona-marsh', Object.assign({ decision: 'selected' }, who)), (e) => e.status === 409);
  const k = await svc.account('keystone');
  assert.deepStrictEqual(k.suggestions.map((s) => s.id), ['PRV-zoominfo-tasha-greene', 'PRV-demandbase-priya-raman']);
  assert.ok(!k.who.some((w) => w.person === 'PRV-zoominfo-tasha-greene'), 'not on the list until added');
  const after = await svc.decideContact('keystone', 'PRV-zoominfo-tasha-greene', Object.assign({ decision: 'selected' }, who));
  const tasha = after.who.find((w) => w.person === 'PRV-zoominfo-tasha-greene');
  assert.strictEqual(tasha.state, 'added');
  assert.strictEqual(after.whether.template, 50, 'readiness is unchanged by an added suggestion');
  const h = await svc.handoff('keystone', who);
  const c = h.contacts.find((x) => x.id === 'PRV-zoominfo-tasha-greene');
  assert.strictEqual(c.source, 'ZoomInfo');
  assert.ok(c.channels.includes('email'));
  const log = await svc.audit();
  assert.ok(log.some((e) => /Added Tasha Greene from ZoomInfo/.test(e.detail)));
});
