/* Buying Group Intelligence cockpit.
   Decision chain: Which accounts -> Why now -> Who to contact -> What to do next -> Execute through GTM Orbit.
   "Who to contact" keeps the storyline: Contact readiness (WHETHER) -> Buying-group gaps (WHAT) -> Recommended contacts (WHO).
   Talks to the HTTP API when served by app/server.js. The static demo page (demo/index.html) runs the same
   service in the browser over a snapshot and keeps your clicks in this browser only. */
(function () {
  const STATE = { keep_warm: ['Keep warm', 'good'], reach_out: ['Reach out', 'accent'], confirm: ['Confirm first', 'warn'], gap: ['Gap', 'bad'], connector: ['Connector', ''], chosen: ['Chosen by you', 'accent'] };
  const GATE = { accepted: ['Accepted', 'good'], not_now: ['Not now', ''], awaiting: ['Awaiting you', 'warn'], not_picked: null };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (id) => document.getElementById(id);
  const chip = (t, k) => `<span class="chip ${k || ''}">${esc(t)}</span>`;
  let api = null, cockpit = null, current = null, reasons = [], lastHandoff = {};

  // ---- API: HTTP, or the same service in the page for the static demo ----
  function httpApi() {
    const call = (method, url, body) => fetch(url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      .then((r) => r.json().then((j) => { if (!r.ok) throw new Error(j.error || r.statusText); return j; }));
    return {
      cockpit: () => call('GET', '/api/cockpit'), account: (k) => call('GET', '/api/accounts/' + encodeURIComponent(k)),
      reasons: () => call('GET', '/api/reasons'), audit: () => call('GET', '/api/audit?limit=60'),
      decideAccount: (k, b) => call('POST', `/api/accounts/${encodeURIComponent(k)}/decision`, b),
      decideContact: (k, id, b) => call('POST', `/api/accounts/${encodeURIComponent(k)}/contacts/${encodeURIComponent(id)}/decision`, b),
      handoff: (k) => call('POST', `/api/accounts/${encodeURIComponent(k)}/handoff`, {}),
      reset: () => call('POST', '/api/reset', {}),
      mode: () => call('GET', '/api/health').then((h) => h.mode).catch(() => 'unknown')
    };
  }
  function demoApi(snapshot) {
    const KEY = 'bgi-demo-v2';
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* storage unavailable */ }
    const store = window.BGIService.createMemoryStore(snapshot, saved, (st) => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* in-memory only */ } });
    const svc = window.BGIService.createService(store);
    const who = { actor: (snapshot.run.owner && snapshot.run.owner.name ? snapshot.run.owner.name : 'Seller') + ' (demo)', via: 'web' };
    return {
      cockpit: () => svc.cockpit(), account: (k) => svc.account(k), reasons: () => Promise.resolve(svc.REASONS), audit: () => svc.audit(60),
      decideAccount: (k, b) => svc.decideAccount(k, Object.assign({}, b, who)),
      decideContact: (k, id, b) => svc.decideContact(k, id, Object.assign({}, b, who)),
      handoff: (k) => svc.handoff(k, who).then((h) => { h.orbit = { status: 'demo', message: 'Demo page: in the running app this starts GTM Orbit, which drafts one message per person for your approval.' };
        return svc.logAudit({ actor: 'bgi', level: 'SYSTEM', event: 'ORBIT_NOT_REACHED', detail: h.account_name + ' · demo page, no Orbit server' }).then(() => h); }),
      reset: () => store.reset()
    };
  }

  // ---- account list ----
  function renderList() {
    const picked = cockpit.accounts.filter((a) => a.picked || a.slot === 'exploration');
    const rest = cockpit.accounts.filter((a) => !picked.includes(a));
    const item = (a) => {
      const g = GATE[a.gate];
      return `<li class="acct ${a.key === current ? 'active' : ''}" data-key="${esc(a.key)}">
        <div class="acct-row"><span class="acct-name">${esc(a.name)}</span>${a.rank ? chip('#' + a.rank) : ''}</div>
        <div class="acct-meta">${esc(a.segment)} · ${esc(a.action || a.motion)}${a.gate === 'accepted' ? ' · readiness ' + a.readiness : ''}</div>
        ${g ? `<div style="margin-top:5px">${chip(g[0], g[1])}</div>` : ''}</li>`;
    };
    $('accounts').innerHTML = `<li class="group">Today's picks · Account Focus</li>${picked.map(item).join('')}<li class="group">Not in today's picks</li>${rest.map(item).join('')}`;
    $('accounts').querySelectorAll('li.acct').forEach((li) => li.addEventListener('click', () => select(li.dataset.key)));
  }

  function step(n, q, title, answer, body, locked) {
    return `<section class="step ${locked ? 'locked' : ''}"><div class="step-head"><span class="q">${n} · ${esc(q)}</span><h2>${esc(title)}</h2><span class="ans">${answer || ''}</span></div>${body}</section>`;
  }

  // 1 + 2: Which accounts, Why now (from Account Focus)
  function whichAndWhy(a) {
    const w = a.where;
    if (!w) return step(1, 'Which accounts', 'Account priority', '', '<div class="lockmsg">No Account Focus data for this account.</div>');
    const s = w.scores || {}, v = (x) => (x == null ? '—' : x);
    const pos = w.picked ? `Rank ${w.rank} of today's ${cockpit.picks.length}` : w.slot === 'exploration' ? 'Exploration slot' : w.rank ? `Rank ${w.rank} · ${w.slot}` : 'Not scored';
    const buttons = a.gate === 'accepted'
      ? `${chip('Accepted' + (a.decision ? ' by ' + a.decision.actor : ''), 'good')}<button data-act="reopen">Undo</button>`
      : `<button class="primary" data-act="accept">Accept account</button><button data-act="notnow">Not now</button>${a.gate === 'not_now' ? chip('Marked not now') : ''}`;
    return step(1, 'Which accounts', 'Account priority', esc(pos), `<div class="step-body">
        <div class="kpis">
          <div class="kpi"><div class="k">Priority</div><div class="v">${v(s.P)}</div></div>
          <div class="kpi"><div class="k">Attractiveness</div><div class="v">${v(s.A)}</div></div>
          <div class="kpi"><div class="k">Momentum</div><div class="v">${v(s.M)}</div></div>
          <div class="kpi"><div class="k">Confidence</div><div class="v">${v(s.C)}</div></div>
        </div>
        <div class="actions" style="margin-top:12px">${buttons}</div>
        <div class="meta" style="margin-top:6px">${esc(w.source)}</div></div>`)
      + step(2, 'Why now', w.action ? w.action.kind : 'Why now', '', `<div class="step-body">
        <div class="why">${esc(w.why || 'No cited why-now yet.')}</div>
        ${w.action ? `<div class="why"><b>Account Focus suggests:</b> ${esc(w.action.title)}</div>` : ''}
        ${(w.refs || []).length ? `<div class="meta" style="margin-top:6px">Evidence: ${w.refs.map((r) => chip(r)).join('')}</div>` : ''}</div>`);
  }

  // 3: Who to contact = WHETHER (readiness) -> WHAT (gaps) -> WHO (recommended)
  function whoToContact(a) {
    if (a.locked) return step(3, 'Who to contact', 'Buying group', '', `<div class="lockmsg">Accept the account to open its ${a.template.length}-seat buying group and recommended contacts.</div>`, true);
    const r = a.whether, e = a.eligibility;
    const merged = e.duplicates.reduce((t, d) => t + d.dropped.length, 0);
    const whether = `<div class="step-body"><div class="meta" style="margin-bottom:8px"><b>Whether</b> you can execute · contact readiness</div>
      <div class="verdict"><div class="gauge ${r.verdict.level}">${r.template}</div>
        <div><b>${esc(r.verdict.text)}</b><div class="meta">${r.seats_engaged} of ${r.seats_required} required seats engaged · ${r.gaps} gaps · ${esc(a.segment.label)} template, ${esc(a.account.motion.toLowerCase())}. On the old four fixed roles this read ${r.legacy_four_roles}.</div></div></div>
      <div class="funnel"><b>${e.found}</b> records found → ${merged ? `<b>${merged}</b> duplicate merged → ` : ''}${e.suppressed.length ? `<b>${e.suppressed.length}</b> suppressed → ` : ''}<b>${e.eligible}</b> eligible people</div>
      ${e.suppressed.length || merged ? `<div class="meta" style="margin-top:4px">${e.suppressed.map((x) => chip(x.name + ': ' + x.reason, 'bad')).join('')}${e.duplicates.map((d) => chip(d.dropped.map((x) => x.name).join(', ') + ' merged into ' + d.kept)).join('')}</div>` : ''}</div>`;
    const seatName = (s) => (a.template.find((t) => t.role === s.role) || {}).label + (s.second ? ' (2nd)' : '');
    const seats = a.slate.map((s) => { const p = a.people.find((x) => x.id === s.person);
      return `<div class="seat ${s.state}"><div class="r">${esc(seatName(s))}</div><div class="p">${p ? esc(p.name) : 'Empty'}</div><div class="p">${STATE[s.state][0]}${s.required ? '' : ' · optional'}</div></div>`; }).join('');
    const what = `<div class="step-body" style="border-top:1px solid var(--line)"><div class="meta" style="margin-bottom:8px"><b>What</b> is missing · buying-group coverage and stakeholder gaps</div>
      <div class="seats">${seats}</div>
      ${a.what.length ? `<div class="gaps">${a.what.map((g) => `<div class="gapcard"><b>${esc(g.label)}${g.second ? ' (2nd)' : ''}:</b> look for ${esc(g.look_for)}. <span class="meta">${esc(g.path)}</span></div>`).join('')}</div>` : '<div class="meta" style="margin-top:8px">No required seat is empty.</div>'}</div>`;
    const who = `<div class="step-body" style="border-top:1px solid var(--line)"><div class="meta" style="margin-bottom:8px"><b>Who</b> to reach · up to ${cockpit.max_recommended} recommended contacts, in order</div>
      <div class="who">${a.who.map((w) => person(a, w)).join('') || '<div class="meta">No eligible person yet. Start with the gaps above.</div>'}</div>
      <details><summary>Everyone we found (${a.people.length})</summary>${peopleTable(a)}</details></div>`;
    return step(3, 'Who to contact', 'Buying group', `${a.who.length} recommended · ${r.gaps} gaps`, whether + what + who);
  }

  function person(a, w) {
    const st = w.decision || {};
    const [label, kind] = STATE[w.state] || [w.state, ''];
    const swaps = a.people.filter((x) => !x.blocked && !a.who.some((y) => y.person === x.id));
    const status = st.decision === 'selected' ? chip('Selected', 'good') : st.decision === 'rejected' ? chip('Not now: ' + st.reason, 'bad') : '';
    const claims = (w.why_claims || []).map((c) => `${esc(c.text)} <span class="refs">${c.refs.map((r) => esc(r)).join(', ')}</span>`).join(' · ');
    return `<div class="person ${st.decision === 'rejected' ? 'dropped' : ''}" data-id="${esc(w.person)}">
      <div class="n">${w.rank}</div>
      <div><div class="name"><b>${esc(w.name)}</b> <span class="t">· ${esc(w.title || 'no title')} · ${esc(w.role_label)}${w.seat ? '' : ' (no seat)'}</span></div>
        <div class="wh">${claims || esc(w.why)}</div>
        <div class="actions">${chip(label, kind)}${w.path ? chip('Next: ' + w.path) : ''}${status}</div>
        <div class="actions">
          <button data-act="select" ${st.decision === 'selected' ? 'disabled' : ''}>Select</button>
          <select data-act="reject" aria-label="Not now, with a reason"><option value="">Not now…</option>${reasons.map((r) => `<option>${esc(r)}</option>`).join('')}</select>
          ${swaps.length ? `<select data-act="swap" aria-label="Swap for someone else"><option value="">Swap for…</option>${swaps.map((x) => `<option value="${esc(x.id)}">${esc(x.name)} · ${esc(x.role_label || '')}</option>`).join('')}</select>` : ''}
        </div></div>
      <div class="score">${w.score}<small>score</small></div></div>`;
  }

  function peopleTable(a) {
    return `<table><thead><tr><th>Person</th><th>Role</th><th>Sources</th><th>Score</th><th>Status</th></tr></thead><tbody>${a.people.map((p) => `<tr>
      <td><b>${esc(p.name)}</b><br><span class="meta">${esc(p.title || 'no title')}</span></td>
      <td>${esc(p.role_label || '—')}<br><span class="meta">${p.role_confidence ? Math.round(p.role_confidence * 100) + '% · ' + esc(p.role_basis) : ''}</span></td>
      <td>${p.sources.map((s) => chip(s)).join('')}</td>
      <td>${p.score == null ? '—' : p.score}${p.caps.length ? '<br><span class="meta">' + esc(p.caps[0]) + '</span>' : ''}</td>
      <td>${p.blocked ? chip(p.blocked, 'bad') : a.who.some((w) => w.person === p.id) ? chip('Recommended', 'accent') : p.on_slate ? chip('In buying group') : chip('Bench')}${p.identity === 'unverified' ? chip('Unverified', 'warn') : ''}</td></tr>`).join('')}</tbody></table>`;
  }

  // 4 + 5: What to do next, Execute through GTM Orbit
  function nextAndExecute(a, log) {
    if (a.locked) return step(4, 'What to do next', 'Seller action', '', '<div class="lockmsg">Unlocks after you accept the account.</div>', true)
      + step(5, 'Execute', 'Through GTM Orbit', '', '<div class="lockmsg">Selected people go to GTM Orbit, which drafts outreach for your approval.</div>', true);
    const plan = a.who.filter((w) => !(w.decision && w.decision.decision === 'rejected')).map((w) => {
      const sel = w.decision && w.decision.decision === 'selected';
      const what = w.state === 'keep_warm' ? 'Next touch: share the next step' : w.state === 'confirm' ? 'Confirm identity, then reach out' : (w.path || 'Reach out');
      return `<div>${sel ? '✓' : '○'} <b>${esc(w.name)}</b> · ${esc(what)}</div>`; }).join('');
    const h = lastHandoff[a.key];
    const mine = log.filter((l) => l.detail && l.detail.indexOf(a.account.name) === 0 && l.level === 'HUMAN');
    return step(4, 'What to do next', 'Seller action', `${a.selected.length} selected`, `<div class="step-body">
        <div class="meta" style="margin-bottom:6px">Select the people to work now, swap anyone, or mark not now with a reason. Reasons tune the recommendations.</div>${plan}</div>`)
      + step(5, 'Execute', 'Through GTM Orbit', h ? chip('Sent', 'good') : '', `<div class="step-body">
        <div class="actions"><button class="primary" data-act="orbit" ${a.selected.length ? '' : 'disabled'}>Send ${a.selected.length || ''} to Orbit</button>
        <span class="meta">Orbit drafts one message per person with the why-now and evidence. Nothing is sent without your approval.</span></div>
        ${h ? `<div class="${h.orbit && h.orbit.status === 'started' ? 'note-ok' : 'note-warn'}">${esc(h.orbit ? h.orbit.message : 'Hand-off saved.')}</div>` : ''}
        ${mine.length ? `<div class="log">${mine.map((l) => `<div>${esc(String(l.at).replace('T', ' ').slice(0, 16))} · ${esc(l.detail.slice(a.account.name.length + 3))}</div>`).join('')}</div>` : ''}</div>`);
  }

  function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 4000); }

  async function select(key) {
    current = key;
    try {
      const [a, log] = await Promise.all([api.account(key), api.audit()]);
      $('detail').innerHTML = `<h1>${esc(a.account.name)}</h1>
        <div class="meta">${chip(a.segment.label, 'accent')}${chip(a.account.motion)}${a.account.employees ? chip(a.account.employees.toLocaleString() + ' employees') : chip('employees unknown', 'warn')}${chip(a.account.type)}${chip(a.template.length + '-seat buying group')}</div>
        ${a.segment.note ? `<div class="meta" style="margin-top:6px">${esc(a.segment.note)}</div>` : ''}
        ${whichAndWhy(a)}${whoToContact(a)}${nextAndExecute(a, log)}`;
      wire(a);
      renderList();
      try { history.replaceState(null, '', '#' + key); } catch (e) { /* file:// */ }
    } catch (e) { toast(e.message); }
  }

  function act(promise, key) {
    return promise.then(() => api.cockpit()).then((c) => { cockpit = c; return select(key); }).catch((e) => toast(e.message));
  }

  function wire(a) {
    const k = a.key, d = $('detail');
    const on = (sel, ev, fn) => d.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, fn));
    const pid = (el) => el.closest('.person').dataset.id;
    on('[data-act=accept]', 'click', () => act(api.decideAccount(k, { decision: 'accepted' }), k));
    on('[data-act=notnow]', 'click', () => act(api.decideAccount(k, { decision: 'not_now' }), k));
    on('[data-act=reopen]', 'click', () => act(api.decideAccount(k, { decision: 'reopened' }), k));
    on('[data-act=select]', 'click', (ev) => act(api.decideContact(k, pid(ev.target), { decision: 'selected' }), k));
    on('[data-act=reject]', 'change', (ev) => { if (ev.target.value) act(api.decideContact(k, pid(ev.target), { decision: 'rejected', reason: ev.target.value }), k); });
    on('[data-act=swap]', 'change', (ev) => { if (ev.target.value) act(api.decideContact(k, pid(ev.target), { decision: 'rejected', reason: 'Swapped', swap_for: ev.target.value }), k); });
    on('[data-act=orbit]', 'click', () => act(api.handoff(k).then((h) => { lastHandoff[k] = h; toast(h.orbit ? h.orbit.message : 'Sent to Orbit'); }), k));
  }

  async function start() {
    api = window.BGI_SNAPSHOT ? demoApi(window.BGI_SNAPSHOT) : httpApi();
    try {
      [cockpit, reasons] = await Promise.all([api.cockpit(), api.reasons()]);
      $('today').textContent = 'Data as of ' + cockpit.as_of + (window.BGI_SNAPSHOT ? ' · synthetic demo' : '');
      const reset = $('reset');
      if (reset && api.mode && (await api.mode()) === 'live') reset.hidden = true;
      if (reset) reset.addEventListener('click', () => api.reset().then(() => api.cockpit()).then((c) => { cockpit = c; lastHandoff = {}; select(current); }));
      const h = location.hash.slice(1);
      select(cockpit.accounts.some((x) => x.key === h) ? h : (cockpit.picks[0] || cockpit.accounts[0].key));
    } catch (e) { $('detail').textContent = 'Could not load: ' + e.message; }
  }
  start();
})();
