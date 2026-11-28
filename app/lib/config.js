'use strict';
// Reads configuration from the environment (.env) and command-line flags, and explains what is missing.
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

function flag(name) { return process.argv.includes('--' + name); }
function opt(name) {
  const hit = process.argv.find((a) => a.startsWith('--' + name + '='));
  return hit ? hit.split('=').slice(1).join('=') : undefined;
}

function load() {
  const env = process.env;
  const offline = flag('offline') || env.BGI_MODE === 'offline' || (!env.DATABASE_URL && env.BGI_MODE !== 'live');
  return {
    mode: offline ? 'offline' : 'live',
    host: opt('host') || env.BGI_HOST || '127.0.0.1',
    port: Number(opt('port') || env.BGI_PORT || 3300),
    owner: env.BGI_OWNER_NAME || 'Alex Rivera',
    slack: {
      enabled: !flag('no-slack') && Boolean(env.SLACK_BOT_TOKEN || env.SLACK_APP_TOKEN),
      botToken: env.SLACK_BOT_TOKEN, appToken: env.SLACK_APP_TOKEN,
      sellerIds: (env.BGI_SELLER_SLACK_IDS || '').split(',').map((s) => s.trim()).filter(Boolean),
      consoleUrl: env.BGI_PUBLIC_URL || null
    },
    orbit: {
      // GTM Orbit's local server. The hand-off calls Orbit's existing POST /api/runs; Orbit's code is unchanged.
      enabled: env.ORBIT_HANDOFF !== 'off' && !flag('no-orbit'),
      url: (env.ORBIT_URL || 'http://127.0.0.1:3030').replace(/\/+$/, '')
    },
    database: { url: env.DATABASE_URL }
  };
}

/* Each check names the exact setting and the doc step that fixes it. */
function check(cfg) {
  const problems = [];
  if (cfg.mode === 'live') {
    const u = cfg.database.url;
    if (!u) problems.push({ key: 'DATABASE_URL', fix: 'Set your Postgres connection string. See docs/SETUP_POSTGRES.md, step 3' });
    else if (!/^postgres(ql)?:\/\//.test(u)) problems.push({ key: 'DATABASE_URL', fix: 'Must start with postgres:// or postgresql://. See docs/SETUP_POSTGRES.md, step 3' });
  }
  if (cfg.slack.enabled) {
    if (!cfg.slack.botToken || !cfg.slack.botToken.startsWith('xoxb-')) problems.push({ key: 'SLACK_BOT_TOKEN', fix: 'Must start with xoxb-. See docs/SETUP_SLACK.md, step 4' });
    if (!cfg.slack.appToken || !cfg.slack.appToken.startsWith('xapp-')) problems.push({ key: 'SLACK_APP_TOKEN', fix: 'Must start with xapp-. See docs/SETUP_SLACK.md, step 5' });
  }
  return problems;
}

module.exports = { load, check };
