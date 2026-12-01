'use strict';
// Live mode against a real Postgres. Skipped unless TEST_DATABASE_URL is set.
// USE A THROWAWAY DATABASE: this test drops and recreates schema "bgi" there, and sets a test password on the "bgi_app" login.
//   TEST_DATABASE_URL=postgres://user:pass@localhost:5432/bgi_test npm test
const test = require('node:test');
const assert = require('node:assert');
const { spawn, execFileSync } = require('node:child_process');
const path = require('node:path');
const net = require('node:net');
const { Pool } = require('pg');

const URL_ = process.env.TEST_DATABASE_URL;
const APP = path.join(__dirname, '..');
const skip = URL_ ? false : 'set TEST_DATABASE_URL to a throwaway Postgres database to run';
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });

test('Postgres: setup, engine run, views, least-privilege app login, and the whole chain live', { skip }, async () => {
  const admin = new Pool({ connectionString: URL_ });
  try {
    await admin.query('DROP SCHEMA IF EXISTS bgi CASCADE');
    // The bgi_app login is shared across databases on one server, so it is reused, not dropped; setup re-grants it.
    const out = execFileSync(process.execPath, ['scripts/db-setup.js', '--app-role'], { cwd: APP, env: Object.assign({}, process.env, { BGI_ADMIN_DATABASE_URL: URL_, DATABASE_URL: '' }) }).toString();
    assert.match(out, /Run 1 written: 25 accounts/);

    const one = async (sql) => (await admin.query(sql)).rows;
    const counts = (await one('SELECT (SELECT count(*) FROM bgi.account)::int a, (SELECT count(*) FROM bgi.contact)::int c, (SELECT count(*) FROM bgi.signal)::int s, (SELECT count(*) FROM bgi.run)::int r'))[0];
    assert.deepStrictEqual(counts, { a: 25, c: 57, s: 61, r: 1 });
    // The run in Postgres is the same run offline mode uses.
    const payload = (await one('SELECT payload FROM bgi.run'))[0].payload;
    assert.deepStrictEqual(payload, require('../mock/fixtures.json').run);
    // Data quality and the provider waterfall are queryable as views.
    assert.deepStrictEqual((await one("SELECT fresh_share_pct, stale, blocked FROM bgi.v_data_quality WHERE account_key = 'GTM-0024'"))[0], { fresh_share_pct: 80, stale: 1, blocked: 1 });
    assert.deepStrictEqual((await one("SELECT provider, result FROM bgi.v_sourcing_attempt WHERE account_key = 'GTM-0024' AND seat_role = 'procurement' ORDER BY step")).map((r) => r.provider + ':' + r.result), ['ZoomInfo:risky', 'Demandbase:match']);
    assert.strictEqual((await one('SELECT count(*)::int n FROM bgi.provider_record'))[0].n, 17);
    const ready = await one("SELECT account_key, readiness, readiness_four_roles, gate FROM bgi.v_readiness WHERE account_key IN ('GTM-0024','GTM-0001') ORDER BY account_key");
    assert.deepStrictEqual(ready.map((r) => [r.account_key, r.readiness, r.readiness_four_roles, r.gate]), [['GTM-0001', 21, 38, 'accepted'], ['GTM-0024', 50, 88, 'accepted']]);
    const seats = await one("SELECT state FROM bgi.v_buying_group WHERE account_key = 'GTM-0024' ORDER BY seat_order");
    assert.strictEqual(seats.length, 7);
    assert.strictEqual(seats.filter((s) => s.state === 'gap').length, 3);
    assert.strictEqual((await one("SELECT count(*)::int n FROM bgi.audit WHERE event = 'CLAIM_REMOVED'"))[0].n, 1);
    assert.strictEqual((await one("SELECT count(*)::int n FROM bgi.v_recommended WHERE account_key = 'GTM-0024'"))[0].n, 4);

    // The app logs in as bgi_app (test-only password set here; in real use you set it with \password).
    await admin.query("ALTER ROLE bgi_app PASSWORD 'test-only-password'");
    const u = new URL(URL_); u.username = 'bgi_app'; u.password = 'test-only-password';
    const appUrl = u.toString();
    const app = new Pool({ connectionString: appUrl });
    await assert.rejects(app.query("INSERT INTO bgi.run (as_of, version, model, payload) VALUES (now(), 'x', 'x', '{}')"), /permission denied/);
    await assert.rejects(app.query('DELETE FROM bgi.decision'), /permission denied/);
    await app.end();

    const port = await freePort(), orbitPort = await freePort();
    const child = spawn(process.execPath, ['server.js', '--no-slack', `--port=${port}`], {
      cwd: APP, env: Object.assign({}, process.env, { DATABASE_URL: appUrl, BGI_MODE: 'live', ORBIT_URL: `http://127.0.0.1:${orbitPort}`, SLACK_BOT_TOKEN: '', SLACK_APP_TOKEN: '' }) });
    let log = '';
    child.stdout.on('data', (d) => { log += d; });
    try {
      await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('server did not start: ' + log)), 10000);
        child.stdout.on('data', () => { if (log.includes('cockpit at')) { clearTimeout(t); resolve(); } });
      });
      const base = `http://127.0.0.1:${port}`;
      const get = async (p) => (await fetch(base + p)).json();
      const post = async (p, b) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b || {}) }); return { status: r.status, body: await r.json() }; };
      const health = await get('/api/health');
      assert.strictEqual(health.mode, 'live');
      assert.strictEqual(health.ok, true);
      assert.strictEqual((await post('/api/accounts/GTM-0011/decision', { decision: 'accepted' })).status, 200);
      const pc = await get('/api/accounts/GTM-0011');
      assert.strictEqual(pc.locked, false);
      assert.strictEqual((await post(`/api/accounts/GTM-0011/contacts/${pc.who[0].person}/decision`, { decision: 'selected' })).status, 200);
      assert.strictEqual((await post(`/api/accounts/GTM-0011/contacts/${pc.who[1].person}/decision`, { decision: 'rejected', reason: 'Wrong person' })).status, 200);
      const h = await post('/api/accounts/GTM-0011/handoff');
      assert.strictEqual(h.status, 200);
      assert.strictEqual(h.body.orbit.status, 'unreachable');
      assert.strictEqual((await post('/api/reset')).status, 400, 'reset is offline only');
      const rec = await one("SELECT person_id, decision, reason FROM bgi.v_recommended WHERE account_key = 'GTM-0011' AND decision IS NOT NULL ORDER BY rank");
      assert.deepStrictEqual(rec.map((r) => r.decision), ['selected', 'rejected']);
      assert.strictEqual((await one('SELECT count(*)::int n FROM bgi.handoff'))[0].n, 1);
      const ev = (await one("SELECT event FROM bgi.audit WHERE event IN ('ACCOUNT_ACCEPTED','CONTACT_SELECTED','CONTACT_REJECTED','HANDOFF_TO_ORBIT','ORBIT_NOT_REACHED')")).map((r) => r.event);
      assert.strictEqual(new Set(ev).size, 5);
    } finally { child.kill('SIGTERM'); }
  } finally { await admin.end(); }
});
