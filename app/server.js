#!/usr/bin/env node
'use strict';
// Buying Group Intelligence: web cockpit + HTTP API + optional Slack bot.
//   npm start            live mode when DATABASE_URL (Postgres) is set in .env, otherwise offline
//   npm run offline      always offline (fixtures snapshot, no accounts needed)
const path = require('path');
const express = require('express');
const { load, check } = require('./lib/config');
const { createService, createMemoryStore } = require('./lib/service');

function log(msg) { process.stdout.write(`[bgi] ${msg}\n`); }

function createStore(cfg) {
  if (cfg.mode === 'offline') return createMemoryStore(require('./mock/fixtures.json'));
  return require('./lib/store-postgres').createPostgresStore(cfg);
}

/* Execute through GTM Orbit: start Orbit's outreach run through its own API (POST /api/runs). Never throws:
   if Orbit is off or unreachable, the hand-off record is still saved and the reply says why. */
async function sendToOrbit(orbit, h) {
  const consoleUrl = orbit.url + '/#' + encodeURIComponent(h.account_key);
  if (!orbit.enabled) return { status: 'off', console_url: consoleUrl, message: 'Orbit hand-off is turned off (ORBIT_HANDOFF=off). The hand-off was saved.' };
  try {
    const r = await fetch(orbit.url + '/api/runs', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ account: h.account_key, contacts: h.contacts.map((c) => c.id), source: 'buying-group-intelligence' }),
      signal: AbortSignal.timeout(4000)
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) return { status: 'rejected', console_url: consoleUrl, message: 'GTM Orbit answered ' + r.status + ': ' + (body.error || 'no detail') };
    return { status: 'started', job_id: body.jobId || null, console_url: consoleUrl, message: 'GTM Orbit is drafting outreach for ' + h.contacts.length + ' people at ' + h.account_name + '.' };
  } catch (e) {
    return { status: 'unreachable', console_url: consoleUrl, message: 'GTM Orbit is not running at ' + orbit.url + '. The hand-off was saved; start Orbit and send again.' };
  }
}

function createServer(cfg, store) {
  const svc = createService(store);
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '20kb' }));
  app.use(express.static(path.join(__dirname, 'public')));
  // The service rules also run in the browser for the static demo; serve the same file read-only.
  app.get('/service.js', (req, res) => res.sendFile(path.join(__dirname, 'lib', 'service.js')));

  const wrap = (fn) => (req, res) => Promise.resolve().then(() => fn(req, res))
    .then((out) => res.json(out))
    .catch((e) => {
      const status = e.status || (e.type === 'entity.parse.failed' ? 400 : 500);
      if (status >= 500) log(`error on ${req.method} ${req.path}: ${e.message}`);
      res.status(status).json({ error: status >= 500 && !e.status ? 'Server error. Check the server log.' : e.message });
    });
  const actor = (req) => String((req.body && req.body.actor) || req.get('x-bgi-actor') || cfg.owner + ' (web)').slice(0, 80);
  const body = (req) => Object.assign({}, req.body || {}, { actor: actor(req), via: 'web' });

  app.get('/api/health', wrap(async () => {
    const h = await store.health();
    const run = await store.getRun().catch((e) => ({ error: e.message }));
    return { ok: h.ok && !run.error, mode: cfg.mode, as_of: run.as_of || null, version: run.version || null,
      slack: cfg.slack.enabled, orbit: cfg.orbit.enabled ? cfg.orbit.url : 'off', problems: check(cfg), detail: run.error || undefined };
  }));
  app.get('/api/cockpit', wrap(() => svc.cockpit()));
  app.get('/api/accounts/:key', wrap((req) => svc.account(req.params.key)));
  app.post('/api/accounts/:key/decision', wrap((req) => svc.decideAccount(req.params.key, body(req))));
  app.post('/api/accounts/:key/contacts/:id/decision', wrap((req) => svc.decideContact(req.params.key, req.params.id, body(req))));
  app.post('/api/accounts/:key/handoff', wrap(async (req) => {
    const h = await svc.handoff(req.params.key, body(req));
    h.orbit = await sendToOrbit(cfg.orbit, h);
    await svc.logAudit({ actor: 'bgi', level: 'SYSTEM', event: h.orbit.status === 'started' ? 'ORBIT_RUN_STARTED' : 'ORBIT_NOT_REACHED', detail: h.account_name + ' · ' + h.orbit.message });
    return h;
  }));
  app.get('/api/audit', wrap((req) => svc.audit(Math.min(500, Number(req.query.limit) || 200))));
  app.get('/api/reasons', wrap(() => svc.REASONS));
  app.post('/api/reset', wrap(async () => {
    if (!store.reset) throw Object.assign(new Error('Reset is only available offline.'), { status: 400 });
    await store.reset();
    return { ok: true };
  }));
  app.use('/api', (req, res) => res.status(404).json({ error: `No API route ${req.method} ${req.path}` }));
  return { app, svc };
}

function main() {
  const cfg = load();
  const problems = check(cfg);
  if (problems.length) {
    log('Configuration is incomplete:');
    problems.forEach((p) => log(`  ${p.key}: ${p.fix}`));
    if (cfg.mode === 'live') { log('Fix the settings above, or run offline with: npm run offline'); process.exit(1); }
    log('Slack is turned off until the tokens are fixed.');
    cfg.slack.enabled = false;
  }
  if (cfg.mode === 'offline' && process.env.BGI_ADMIN_DATABASE_URL && !process.env.DATABASE_URL) log('Offline because DATABASE_URL is empty. For live mode, add the app login (docs/SETUP_POSTGRES.md, step 5).');
  const store = createStore(cfg);
  const { app, svc } = createServer(cfg, store);
  const server = app.listen(cfg.port, cfg.host, () => {
    log(`${cfg.mode} mode · cockpit at http://${cfg.host}:${cfg.port}`);
    if (cfg.host === '127.0.0.1') log('Only this computer can open it. Set BGI_HOST=0.0.0.0 to share it on your network.');
  });
  server.on('error', (e) => {
    log(e.code === 'EADDRINUSE' ? `Port ${cfg.port} is in use. Stop the other process or run with --port=3301.` : e.message);
    process.exit(1);
  });
  let slack = null;
  if (cfg.slack.enabled) {
    slack = require('./lib/slack').createSlackApp(svc, cfg, log, (h) => sendToOrbit(cfg.orbit, h));
    slack.start().then(() => log('Slack bot connected (Socket Mode). Try /bgi in Slack.'))
      .catch((e) => log('Slack bot could not connect: ' + e.message + '. See docs/TROUBLESHOOTING.md#slack'));
  } else log('Slack bot off (no tokens in .env, or --no-slack).');

  let closing = false;
  const shutdown = (sig) => {
    if (closing) return; closing = true;
    log(`${sig} received, shutting down.`);
    const tasks = [new Promise((r) => server.close(r))];
    if (slack) tasks.push(slack.stop().catch(() => {}));
    if (store.close) tasks.push(store.close());
    Promise.all(tasks).then(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

if (require.main === module) main();
module.exports = { createServer, createStore, sendToOrbit };
