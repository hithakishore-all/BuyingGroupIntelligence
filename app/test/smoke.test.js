'use strict';
// End to end: starts the real server offline on a free port and walks the whole workflow through the HTTP API,
// including failure paths. Also checks that every generated file matches its source.
const test = require('node:test');
const assert = require('node:assert');
const { spawn, execFileSync } = require('node:child_process');
const path = require('node:path');
const net = require('node:net');

const APP = path.join(__dirname, '..');
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });

test('generated files are up to date', () => {
  execFileSync(process.execPath, ['scripts/build-fixtures.js', '--check'], { cwd: APP });
  execFileSync(process.execPath, ['scripts/build-engine-sql.js', '--check'], { cwd: APP });
});

test('offline server: the whole decision chain through the API', async () => {
  const port = await freePort();
  // Orbit is pointed at a closed port, so the hand-off must report "unreachable" without failing.
  const orbitPort = await freePort();
  const child = spawn(process.execPath, ['server.js', '--offline', '--no-slack', `--port=${port}`], {
    cwd: APP, env: Object.assign({}, process.env, { ORBIT_URL: `http://127.0.0.1:${orbitPort}`, SNOWFLAKE_ACCOUNT: '', SLACK_BOT_TOKEN: '', SLACK_APP_TOKEN: '' }) });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  try {
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('server did not start: ' + out)), 10000);
      child.stdout.on('data', () => { if (out.includes('cockpit at')) { clearTimeout(t); resolve(); } });
    });
    const base = `http://127.0.0.1:${port}`;
    const get = async (p) => { const r = await fetch(base + p); return { status: r.status, body: await r.json() }; };
    const post = async (p, b) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b || {}) }); return { status: r.status, body: await r.json() }; };

    const health = await get('/api/health');
    assert.strictEqual(health.status, 200);
    assert.strictEqual(health.body.mode, 'offline');
    assert.strictEqual(health.body.ok, true);

    // 1-2. Which accounts, why now
    const c = await get('/api/cockpit');
    assert.strictEqual(c.body.accounts[0].key, 'GTM-0024');
    // Gate: Pacific Crest is awaiting acceptance
    assert.strictEqual((await post('/api/accounts/GTM-0011/contacts/003ORB000000114AAA/decision', { decision: 'selected' })).status, 409);
    assert.strictEqual((await post('/api/accounts/GTM-0011/decision', { decision: 'accepted' })).status, 200);
    // 3. Who to contact
    const pc = (await get('/api/accounts/pacific')).body;
    assert.strictEqual(pc.locked, false);
    assert.ok(pc.whether && pc.what && pc.who.length);
    // 4. What to do next
    assert.strictEqual((await post('/api/accounts/GTM-0011/contacts/' + pc.who[0].person + '/decision', { decision: 'selected' })).status, 200);
    assert.strictEqual((await post('/api/accounts/GTM-0011/contacts/' + pc.who[1].person + '/decision', { decision: 'rejected' })).status, 400);
    assert.strictEqual((await post('/api/accounts/GTM-0011/contacts/' + pc.who[1].person + '/decision', { decision: 'rejected', reason: 'Not the right time' })).status, 200);
    // 5. Execute through GTM Orbit (not running: saved, reported as unreachable)
    const h = await post('/api/accounts/GTM-0011/handoff');
    assert.strictEqual(h.status, 200);
    assert.strictEqual(h.body.orbit.status, 'unreachable');
    assert.strictEqual(h.body.contacts.length, 1);
    const audit = (await get('/api/audit')).body;
    for (const ev of ['ACCOUNT_ACCEPTED', 'CONTACT_SELECTED', 'CONTACT_REJECTED', 'HANDOFF_TO_ORBIT', 'ORBIT_NOT_REACHED', 'CLAIM_REMOVED']) {
      assert.ok(audit.some((e) => e.event === ev), 'audit has ' + ev);
    }
    // Failure paths
    assert.strictEqual((await get('/api/accounts/nope')).status, 404);
    assert.strictEqual((await get('/api/nothing')).status, 404);
    const badJson = await fetch(base + '/api/accounts/GTM-0024/decision', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
    assert.strictEqual(badJson.status, 400);
    assert.strictEqual((await fetch(base + '/%2e%2e/package.json')).status, 404);
    // Reset puts the demo back
    assert.strictEqual((await post('/api/reset')).status, 200);
    assert.strictEqual((await get('/api/accounts/GTM-0011')).body.locked, true);
    // The page and the shared service script are served
    assert.match(await (await fetch(base + '/')).text(), /Buying Group Intelligence/);
    assert.match(await (await fetch(base + '/service.js')).text(), /createService/);
  } finally {
    child.kill('SIGTERM');
  }
});
