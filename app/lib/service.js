/* Buying Group Intelligence service: the rules for seller actions, shared by the web server, the Slack bot
   and the offline demo page (this file also runs in the browser; it has no dependencies).

   Decision chain: Which accounts -> Why now -> Who to contact -> What to do next -> Execute through GTM Orbit.
   - The buying group is shown only for accounts the seller has accepted (the gate).
   - People can be selected, swapped, or rejected with a reason; suppressed people can never be selected.
   - A provider suggestion for an empty seat can be added by the seller; it is never added or contacted automatically.
   - A hand-off to GTM Orbit needs at least one selected person and carries the cited reasons.
   A store supplies the run (built by the engine) and keeps decisions, hand-offs and audit events. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BGIService = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var REASONS = ['Wrong person', 'Already in touch', 'Not the right time', 'Left the company', 'Other'];
  var ACCOUNT_DECISIONS = ['accepted', 'not_now', 'reopened'];

  // Provider suggestions sit on empty seats (engine: sourcing.waterfall). Sample data in this prototype.
  function suggestionsOf(a) {
    return (a.what || []).map(function (g) { return g.suggestion; }).filter(Boolean);
  }
  function fail(status, message) { var e = new Error(message); e.status = status; return e; }
  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

  function createService(store) {
    function load() {
      return Promise.all([store.getRun(), store.listDecisions()]).then(function (r) { return { run: r[0], decisions: r[1] }; });
    }
    function find(run, q) {
      var s = norm(q);
      var a = run.accounts.filter(function (x) { return norm(x.account.key) === s; })[0]
        || run.accounts.filter(function (x) { return norm(x.account.name).indexOf(s) === 0; })[0]
        || (s.length >= 3 && run.accounts.filter(function (x) { return norm(x.account.name).indexOf(s) >= 0; })[0]);
      if (!a) throw fail(404, 'No account matches "' + q + '". Try a name such as keystone, or a key such as GTM-0024.');
      return a;
    }
    // Latest decision wins, per account (person null) and per person.
    function latest(decisions, key) {
      var acct = null, people = {};
      decisions.forEach(function (d) {
        if (d.account !== key) return;
        if (!d.person) acct = d; else people[d.person] = d;
      });
      return { account: acct, people: people };
    }
    function gateOf(a, d, run) {
      if (d.account && d.account.decision === 'accepted') return 'accepted';
      if (d.account && d.account.decision === 'not_now') return 'not_now';
      var w = a.where || {};
      return (run.picks.indexOf(a.account.key) >= 0 || w.slot === 'exploration') ? 'awaiting' : 'not_picked';
    }
    function summary(a, d, run) {
      var w = a.where || {};
      return { key: a.account.key, name: a.account.name, segment: a.segment.label, segment_key: a.segment.key, motion: a.account.motion,
        rank: w.rank || null, slot: w.slot || null, picked: !!w.picked, action: w.action ? w.action.kind : null,
        priority: w.scores ? w.scores.P : null, readiness: a.whether.template, gaps: a.whether.gaps, gate: gateOf(a, d, run) };
    }
    function audit(e) { e.at = store.now(); return store.addAudit(e); }

    return {
      REASONS: REASONS,
      cockpit: function () {
        return load().then(function (s) {
          var rows = s.run.accounts.map(function (a) { return summary(a, latest(s.decisions, a.account.key), s.run); });
          var rank = function (r) { return r.rank == null ? 999 : r.rank; };
          rows.sort(function (x, y) { return ((y.picked || y.slot === 'exploration') - (x.picked || x.slot === 'exploration')) || rank(x) - rank(y); });
          return { as_of: s.run.as_of, version: s.run.version, owner: s.run.owner, max_recommended: s.run.max_recommended, picks: s.run.picks, accounts: rows };
        });
      },
      account: function (q) {
        return load().then(function (s) {
          var a = find(s.run, q), d = latest(s.decisions, a.account.key), sum = summary(a, d, s.run);
          var out = { key: a.account.key, account: a.account, segment: a.segment, where: a.where, gate: sum.gate,
            decision: d.account, locked: sum.gate !== 'accepted', template: a.template };
          if (out.locked) { out.readiness_preview = a.whether.template; return out; }
          out.whether = a.whether; out.what = a.what; out.eligibility = a.eligibility; out.slate = a.slate; out.people = a.people;
          out.quality = a.quality || null; out.sourcing = a.sourcing || null;
          out.suggestions = suggestionsOf(a).map(function (g) { return Object.assign({}, g, { decision: d.people[g.id] || null }); });
          var extra = function (p) { return { quality: p.quality || null, channels: p.channels || [], channel_note: p.channel_note || null }; };
          out.who = a.who.map(function (w) {
            var p = a.people.filter(function (x) { return x.id === w.person; })[0];
            return Object.assign({}, w, { name: p.name, title: p.title, role_label: p.role_label, score: p.score, why: p.why, why_claims: p.why_claims, decision: d.people[w.person] || null }, extra(p));
          });
          // People the seller swapped in hold no seat but join the list.
          Object.keys(d.people).forEach(function (id) {
            if (d.people[id].decision === 'selected' && !out.who.some(function (w) { return w.person === id; })) {
              var p = a.people.filter(function (x) { return x.id === id; })[0];
              if (p) out.who.push(Object.assign({ rank: out.who.length + 1, person: id, role: p.role, state: 'chosen', path: 'Chosen by you', seat: false,
                name: p.name, title: p.title, role_label: p.role_label, score: p.score, why: p.why, why_claims: p.why_claims, decision: d.people[id] }, extra(p)));
              var g = suggestionsOf(a).filter(function (x) { return x.id === id; })[0];
              if (g) out.who.push({ rank: out.who.length + 1, person: id, role: g.role, state: 'added', seat: false,
                path: g.email ? 'Verify, then direct email' : 'Call or warm intro', name: g.name, title: g.title, role_label: g.role_label, score: null,
                why: 'Fills the empty ' + g.role_label.toLowerCase() + ' seat. Found by ' + g.provider_label + ' via ' + g.via + ', verified ' + g.verified_on,
                why_claims: [{ text: 'Found by ' + g.provider_label + ' for the empty ' + g.role_label.toLowerCase() + ' seat; email ' + g.email_status + ', verified ' + g.verified_on, refs: [g.id] }],
                decision: d.people[id], provider: g.provider_label, quality: { source: g.provider_label, email_status: g.email_status, verified_on: g.verified_on, freshness: 'fresh', flags: g.flags },
                channels: g.channels, channel_note: g.channel_note });
            }
          });
          out.selected = out.who.filter(function (w) { return w.decision && w.decision.decision === 'selected'; }).map(function (w) { return w.person; });
          return out;
        });
      },
      decideAccount: function (q, body) {
        body = body || {};
        if (ACCOUNT_DECISIONS.indexOf(body.decision) < 0) return Promise.reject(fail(400, 'decision must be one of: ' + ACCOUNT_DECISIONS.join(', ')));
        if (body.decision === 'not_now' && body.reason && REASONS.indexOf(body.reason) < 0) return Promise.reject(fail(400, 'reason must be one of: ' + REASONS.join(', ')));
        return store.getRun().then(function (run) {
          var a = find(run, q);
          var d = { account: a.account.key, person: null, decision: body.decision, reason: body.reason || null, actor: body.actor || 'unknown', via: body.via || 'web', at: store.now() };
          return store.addDecision(d).then(function () {
            return audit({ actor: d.actor, level: 'HUMAN', event: 'ACCOUNT_' + d.decision.toUpperCase(), detail: a.account.name + (d.reason ? ' · ' + d.reason : '') + ' · via ' + d.via });
          }).then(function () { return d; });
        });
      },
      decideContact: function (q, personId, body) {
        body = body || {};
        var self = this;
        if (['selected', 'rejected'].indexOf(body.decision) < 0) return Promise.reject(fail(400, 'decision must be selected or rejected'));
        if (body.decision === 'rejected' && REASONS.indexOf(body.reason) < 0 && body.reason !== 'Swapped') return Promise.reject(fail(400, 'A rejection needs a reason: ' + REASONS.join(', ')));
        return self.account(q).then(function (acc) {
          if (acc.locked) throw fail(409, 'Accept ' + acc.account.name + ' first. The buying group opens after the account is accepted.');
          var check = function (id) {
            var p = acc.people.filter(function (x) { return x.id === id; })[0]
              || acc.suggestions.filter(function (x) { return x.id === id; })[0];
            if (!p) throw fail(404, 'No person ' + id + ' at ' + acc.account.name);
            if (p.blocked) throw fail(400, p.name + ' cannot be selected: ' + p.blocked);
            return p;
          };
          var p = check(personId), swapFor = body.swap_for ? check(body.swap_for) : null;
          var base = { account: acc.key, actor: body.actor || 'unknown', via: body.via || 'web', at: store.now() };
          var writes = [];
          if (swapFor) {
            writes.push(Object.assign({ person: p.id, decision: 'rejected', reason: 'Swapped' }, base));
            writes.push(Object.assign({ person: swapFor.id, decision: 'selected', reason: null }, base));
          } else writes.push(Object.assign({ person: p.id, decision: body.decision, reason: body.reason || null }, base));
          return writes.reduce(function (pr, d) { return pr.then(function () { return store.addDecision(d); }); }, Promise.resolve())
            .then(function () {
              var detail = swapFor ? 'Swapped ' + p.name + ' for ' + swapFor.name
                : p.provider_label && body.decision === 'selected' ? 'Added ' + p.name + ' from ' + p.provider_label + ' to the empty ' + p.role_label.toLowerCase() + ' seat'
                : (body.decision === 'selected' ? 'Selected ' : 'Not now: ') + p.name + (body.reason ? ' (' + body.reason + ')' : '');
              return audit({ actor: base.actor, level: 'HUMAN', event: swapFor ? 'CONTACT_SWAPPED' : 'CONTACT_' + body.decision.toUpperCase(), detail: acc.account.name + ' · ' + detail + ' · via ' + base.via });
            })
            .then(function () { return self.account(acc.key); });
        });
      },
      handoff: function (q, body) {
        body = body || {};
        return this.account(q).then(function (acc) {
          if (acc.locked) throw fail(409, 'Accept ' + acc.account.name + ' first.');
          var chosen = acc.who.filter(function (w) { return acc.selected.indexOf(w.person) >= 0; });
          if (!chosen.length) throw fail(400, 'Select at least one person before sending to GTM Orbit.');
          var w = acc.where || {};
          var h = { account_key: acc.key, account_name: acc.account.name, why_now: w.why || null, why_refs: w.refs || [],
            contacts: chosen.map(function (c) { return { id: c.person, name: c.name, title: c.title, role: c.role_label, next_step: c.path,
              channels: c.channels || [], checks: (c.quality && c.quality.flags) || [], source: (c.quality && c.quality.source) || 'CRM',
              reasons: (c.why_claims || []).map(function (x) { return { text: x.text, refs: x.refs }; }) }; }),
            readiness: acc.whether.template, gaps: acc.what.map(function (g) { return g.label; }),
            requested_by: body.actor || 'unknown', via: body.via || 'web', at: store.now() };
          return store.addHandoff(h).then(function () {
            return audit({ actor: h.requested_by, level: 'HUMAN', event: 'HANDOFF_TO_ORBIT', detail: h.account_name + ' · Sent to Orbit: ' + h.contacts.map(function (c) { return c.name; }).join(', ') + ' · via ' + h.via });
          }).then(function () { return h; });
        });
      },
      audit: function (limit) {
        return Promise.all([store.getRun(), store.listAudit()]).then(function (r) {
          return r[1].concat(r[0].audit || []).sort(function (x, y) { return x.at < y.at ? 1 : x.at > y.at ? -1 : 0; }).slice(0, limit || 200);
        });
      },
      logAudit: audit
    };
  }

  /* In-memory store over a fixtures snapshot { run, decisions }. Used offline and by the demo page.
     onChange, when given, receives { decisions, audit, handoffs } after every write (the demo saves it to the browser). */
  function createMemoryStore(snapshot, saved, onChange) {
    var clone = function (x) { return JSON.parse(JSON.stringify(x)); };
    var fresh = function () { return { decisions: clone(snapshot.decisions || []), audit: [], handoffs: [] }; };
    var st = saved && Array.isArray(saved.decisions) ? clone(saved) : fresh();
    var changed = function () { if (onChange) onChange(clone(st)); return Promise.resolve(); };
    return {
      mode: 'offline',
      getRun: function () { return Promise.resolve(snapshot.run); },
      listDecisions: function () { return Promise.resolve(st.decisions.slice()); },
      addDecision: function (d) { st.decisions.push(d); return changed().then(function () { return d; }); },
      listAudit: function () { return Promise.resolve(st.audit.slice()); },
      addAudit: function (e) { st.audit.push(e); return changed().then(function () { return e; }); },
      addHandoff: function (h) { st.handoffs.push(h); return changed().then(function () { return h; }); },
      listHandoffs: function () { return Promise.resolve(st.handoffs.slice()); },
      now: function () { return new Date().toISOString().replace(/\.\d+Z$/, 'Z'); },
      health: function () { return Promise.resolve({ ok: true }); },
      reset: function () { st = fresh(); return changed(); }
    };
  }

  return { createService: createService, createMemoryStore: createMemoryStore, REASONS: REASONS };
}));
