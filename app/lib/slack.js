'use strict';
// Slack bot (Bolt, Socket Mode: no public URL needed). Shares the service with the web cockpit.
const { App, LogLevel } = require('@slack/bolt');
const B = require('./slack-blocks');

function createSlackApp(svc, cfg, log, sendToOrbit) {
  const app = new App({ token: cfg.slack.botToken, appToken: cfg.slack.appToken, socketMode: true, logLevel: LogLevel.WARN });
  const sellerIds = cfg.slack.sellerIds;
  const allowed = (userId) => !sellerIds.length || sellerIds.includes(userId);
  const OWNER_ONLY = 'Only the seller who owns these accounts can make this decision.';
  async function actorName(client, userId) {
    try { const u = await client.users.info({ user: userId }); return u.user.real_name || u.user.name; } catch (e) { return userId; }
  }
  const say = (respond, text) => respond({ response_type: 'ephemeral', replace_original: false, text });
  const show = async (respond, key, replace) => respond({ response_type: 'ephemeral', replace_original: !!replace, blocks: B.accountBlocks(await svc.account(key)), text: 'Buying group' });

  app.command('/bgi', async ({ command, ack, respond }) => {
    await ack();
    const text = (command.text || '').trim();
    try {
      if (!text) return respond({ response_type: 'ephemeral', blocks: B.cockpitBlocks(await svc.cockpit(), cfg.slack.consoleUrl), text: 'Buying groups' });
      if (/^help$/i.test(text)) return respond({ response_type: 'ephemeral', text: B.HELP });
      return show(respond, text);
    } catch (e) { return say(respond, e.status ? e.message : 'Something went wrong. Check the server log.'); }
  });

  app.action('bgi_open', async ({ ack, body, respond }) => {
    await ack();
    try { await show(respond, body.actions[0].value); } catch (e) { await say(respond, e.message); }
  });
  app.action('bgi_accept', async ({ ack, body, client, respond }) => {
    await ack();
    if (!allowed(body.user.id)) return say(respond, OWNER_ONLY);
    try {
      const key = body.actions[0].value;
      await svc.decideAccount(key, { decision: 'accepted', actor: await actorName(client, body.user.id), via: 'slack' });
      await show(respond, key, true);
    } catch (e) { await say(respond, e.status ? e.message : 'Could not save that decision.'); }
  });
  app.action('bgi_select', async ({ ack, body, client, respond }) => {
    await ack();
    if (!allowed(body.user.id)) return say(respond, OWNER_ONLY);
    const [key, person] = body.actions[0].value.split('|');
    try {
      await svc.decideContact(key, person, { decision: 'selected', actor: await actorName(client, body.user.id), via: 'slack' });
      await show(respond, key, true);
    } catch (e) { await say(respond, e.status ? e.message : 'Could not save that decision.'); }
  });
  app.action('bgi_reject', async ({ ack, body, client, respond }) => {
    await ack();
    if (!allowed(body.user.id)) return say(respond, OWNER_ONLY);
    const [key, person] = body.actions[0].value.split('|');
    try {
      const a = await svc.account(key);
      const p = a.people.find((x) => x.id === person);
      await client.views.open({ trigger_id: body.trigger_id, view: B.rejectModal(key, person, p ? p.name : person, svc.REASONS) });
    } catch (e) { await say(respond, e.message); }
  });
  app.view('bgi_reject_submit', async ({ ack, body, view, client }) => {
    const v = view.state.values.reason && view.state.values.reason.value.selected_option;
    if (!v) return ack({ response_action: 'errors', errors: { reason: 'Pick a reason.' } });
    const [key, person] = view.private_metadata.split('|');
    try {
      await svc.decideContact(key, person, { decision: 'rejected', reason: v.value, actor: await actorName(client, body.user.id), via: 'slack' });
      await ack();
      await client.chat.postMessage({ channel: body.user.id, text: `Saved: not now (${v.value}). Reasons tune future recommendations. Run /bgi ${key} to see the update.` });
    } catch (e) { await ack({ response_action: 'errors', errors: { reason: e.message } }); }
  });
  app.action('bgi_orbit', async ({ ack, body, client, respond }) => {
    await ack();
    if (!allowed(body.user.id)) return say(respond, OWNER_ONLY);
    try {
      const h = await svc.handoff(body.actions[0].value, { actor: await actorName(client, body.user.id), via: 'slack' });
      const o = await sendToOrbit(h);
      await svc.logAudit({ actor: 'bgi', level: 'SYSTEM', event: o.status === 'started' ? 'ORBIT_RUN_STARTED' : 'ORBIT_NOT_REACHED', detail: h.account_name + ' · ' + o.message });
      await say(respond, `:rocket: Sent ${h.contacts.map((c) => c.name).join(', ')} to GTM Orbit. ${o.message} Nothing is sent to buyers without your approval in Orbit.`);
    } catch (e) { await say(respond, e.status ? e.message : 'Could not hand off to Orbit.'); }
  });
  app.error(async (err) => log('Slack error: ' + (err && err.message)));
  return app;
}

module.exports = { createSlackApp };
