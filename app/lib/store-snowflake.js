'use strict';
// Live store: reads the latest run from Snowflake and writes seller decisions, hand-offs and audit events back.
// Logs in as the key-pair service user (no password). The run itself is built inside Snowflake by
// BUYING_GROUP_INTEL.CORE.SP_BUILD_BUYING_GROUPS, which runs the same engine as offline mode.
const path = require('path');

function createSnowflakeStore(cfg) {
  const snowflake = require('snowflake-sdk');
  snowflake.configure({ logLevel: 'ERROR' });
  const s = cfg.snowflake;
  const conn = snowflake.createConnection({
    account: s.account, username: s.username, authenticator: 'SNOWFLAKE_JWT',
    privateKeyPath: path.resolve(__dirname, '..', s.privateKeyPath), privateKeyPass: s.privateKeyPass,
    role: s.role, warehouse: s.warehouse, database: s.database, schema: s.schema, application: 'BuyingGroupIntelligence'
  });
  let ready = null;
  function connect() {
    if (!ready) ready = new Promise((resolve, reject) => conn.connect((err) => (err ? reject(err) : resolve())));
    return ready;
  }
  // Snowflake binds JavaScript null/undefined badly, so callers pass '' and SQL uses NULLIF.
  function q(sqlText, binds) {
    return connect().then(() => new Promise((resolve, reject) => {
      conn.execute({ sqlText, binds: (binds || []).map((b) => (b == null ? '' : b)),
        complete: (err, stmt, rows) => (err ? reject(err) : resolve(rows || [])) });
    }));
  }
  const parse = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
  const ts = (iso) => iso.replace('Z', '');
  const AT = "TO_VARCHAR(AT, 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS AT";
  let cache = null, cachedAt = 0;

  return {
    mode: 'live',
    getRun() {
      if (cache && Date.now() - cachedAt < 60000) return Promise.resolve(cache);
      return q('SELECT PAYLOAD FROM BGI_RUN ORDER BY RUN_ID DESC LIMIT 1').then((rows) => {
        if (!rows.length) throw Object.assign(new Error("No run yet. In Snowflake run: CALL BUYING_GROUP_INTEL.CORE.SP_BUILD_BUYING_GROUPS('scripted');"), { status: 503 });
        cache = parse(rows[0].PAYLOAD); cachedAt = Date.now();
        return cache;
      });
    },
    listDecisions() {
      return q(`SELECT ACCOUNT_KEY, PERSON_ID, DECISION, REASON, ACTOR, VIA, ${AT} FROM BGI_DECISION ORDER BY AT, SEQ`)
        .then((rows) => rows.map((r) => ({ account: r.ACCOUNT_KEY, person: r.PERSON_ID || null, decision: r.DECISION, reason: r.REASON || null, actor: r.ACTOR, via: r.VIA, at: r.AT })));
    },
    addDecision(d) {
      return q("INSERT INTO BGI_DECISION (ACCOUNT_KEY, PERSON_ID, DECISION, REASON, ACTOR, VIA, AT) SELECT ?, NULLIF(?, ''), ?, NULLIF(?, ''), ?, ?, TO_TIMESTAMP_NTZ(?)",
        [d.account, d.person, d.decision, d.reason, d.actor, d.via, ts(d.at)]).then(() => d);
    },
    listAudit() {
      return q(`SELECT ${AT}, ACTOR, EVENT, LEVEL, DETAIL FROM BGI_AUDIT ORDER BY AT DESC LIMIT 200`)
        .then((rows) => rows.map((r) => ({ at: r.AT, actor: r.ACTOR, event: r.EVENT, level: r.LEVEL || undefined, detail: r.DETAIL })));
    },
    addAudit(e) {
      return q("INSERT INTO BGI_AUDIT (AT, ACTOR, EVENT, LEVEL, DETAIL) SELECT TO_TIMESTAMP_NTZ(?), ?, ?, NULLIF(?, ''), ?",
        [ts(e.at), e.actor, e.event, e.level, e.detail]).then(() => e);
    },
    addHandoff(h) {
      return q('INSERT INTO BGI_HANDOFF (ACCOUNT_KEY, PAYLOAD, AT) SELECT ?, PARSE_JSON(?), TO_TIMESTAMP_NTZ(?)',
        [h.account_key, JSON.stringify(h), ts(h.at)]).then(() => h);
    },
    now: () => new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    health() { return q('SELECT CURRENT_ROLE() AS R, CURRENT_WAREHOUSE() AS W').then((r) => ({ ok: true, role: r[0].R, warehouse: r[0].W })); },
    close() { return new Promise((resolve) => (conn.isUp() ? conn.destroy(() => resolve()) : resolve())); }
  };
}

module.exports = { createSnowflakeStore };
