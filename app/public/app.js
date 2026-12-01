/* Buying Group Intelligence cockpit.
   Decision chain: Which accounts -> Why now -> Who to contact -> What to do next -> Execute through GTM Orbit.
   "Who to contact" keeps the storyline: contact readiness (whether) -> buying-group gaps (what) -> recommended contacts (who).
   Talks to the HTTP API when served by app/server.js. The static demo page (demo/index.html) runs the same
   service in the browser over a snapshot and keeps your clicks in this browser only. */
(function () {
  const STATE = { keep_warm: 'Keep warm', reach_out: 'Reach out', confirm: 'Confirm first', gap: 'Empty seat', connector: 'Connector', chosen: 'Chosen by you', added: 'Added from a provider' };
  const SOURCE = { crm: 'CRM record', call: 'Call recording', public: 'Public news' };
  const GATE = { accepted: 'Accepted', not_now: 'Not now', awaiting: 'Needs your call', not_picked: null };
  const VERDICT_COLOR = { ready: 'var(--good)', partial: 'var(--warn)', not_ready: 'var(--bad)' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (id) => document.getElementById(id);
  const rc = (role) => `--rc: var(--r-${esc(role)}, var(--ink-3))`;
  const initials = (n) => String(n || '?').replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  const verdictColor = (r) => (r >= 60 ? VERDICT_COLOR.ready : r >= 40 ? VERDICT_COLOR.partial : VERDICT_COLOR.not_ready);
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
      handoff: (k) => svc.handoff(k, who).then((h) => { h.orbit = { status: 'demo', message: 'Saved. In the running app this starts GTM Orbit, which drafts one message per person for your approval.' };
        return svc.logAudit({ actor: 'bgi', level: 'SYSTEM', event: 'ORBIT_NOT_REACHED', detail: h.account_name + ' · demo page, no Orbit server' }).then(() => h); }),
      reset: () => store.reset()
    };
  }

  // ---- account list ----
  function renderList() {
    const picked = cockpit.accounts.filter((a) => a.picked || a.slot === 'exploration');
    const rest = cockpit.accounts.filter((a) => !picked.includes(a));
    const item = (a) => {
      const open = a.gate === 'accepted';
      const ring = open ? `<div class="mini-ring num" style="--p:${a.readiness};--c:${verdictColor(a.readiness)}"><span>${a.readiness}</span></div>`
        : `<div class="mini-ring locked" title="Readiness opens after you accept"><span>${a.rank ? '#' + a.rank : '–'}</span></div>`;
      const g = GATE[a.gate];
      return `<li class="acct ${a.key === current ? 'active' : ''}" data-key="${esc(a.key)}" tabindex="0" role="button" aria-label="${esc(a.name)}">
        ${ring}
        <div><div class="acct-name">${esc(a.name)}</div>
        <div class="acct-meta">${open && a.rank ? `<span class="rank">#${a.rank}</span>` : ''}<span>${esc(a.segment)}</span><span>${esc(a.action || a.motion)}</span>${g ? `<span class="gate ${a.gate}">${g}</span>` : ''}</div></div></li>`;
    };
    $('accounts').innerHTML = `<li class="group">Today's picks from Account Focus</li>${picked.map(item).join('')}<li class="group">Rest of your book</li>${rest.map(item).join('')}`;
    $('accounts').querySelectorAll('li.acct').forEach((li) => {
      li.addEventListener('click', () => select(li.dataset.key));
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(li.dataset.key); } });
    });
  }

  // ---- where the seller is in the chain, and the one thing to do next ----
  function progress(a) {
    const sent = !!lastHandoff[a.key] || (a.log || []).some((l) => l.event === 'HANDOFF_TO_ORBIT');
    const accepted = a.gate === 'accepted';
    const selected = accepted ? a.selected.length : 0;
    const steps = [true, true, accepted, selected > 0, sent];
    const now = steps.indexOf(false);
    let next;
    if (!accepted) next = { text: `<b>Accept ${esc(a.account.name)}</b> to open its ${a.template.length}-seat buying group and see who to contact.`, act: 'accept', label: 'Accept account' };
    else if (!a.who.length) next = { text: `<b>No one to contact yet.</b> Start with the empty seats below: each one says who to look for.`, act: 'jump-what', label: 'See empty seats' };
    else if (!selected) next = { text: `<b>Pick who to work this week.</b> ${a.who.length} people are recommended, in order.`, act: 'jump-who', label: 'Review people' };
    else if (!sent) next = { text: `<b>${selected} selected.</b> Send them to GTM Orbit to draft outreach for your approval.`, act: 'orbit', label: `Send ${selected} to Orbit` };
    else next = { text: `<b>Sent to GTM Orbit.</b> ${a.what.length ? `Next, fill the ${a.what.length} empty seat${a.what.length > 1 ? 's' : ''}.` : 'Every required seat is covered.'}`, act: a.what.length ? 'jump-what' : null, label: 'See empty seats' };
    return { steps, now: now < 0 ? 5 : now, next };
  }

  function chain(p) {
    const items = [['Which accounts', 'Account Focus', 's1'], ['Why now', 'Account Focus', 's2'], ['Who to contact', 'Buying group', 's3'], ['What to do next', 'Your call', 's4'], ['Execute', 'GTM Orbit', 's5']];
    return `<nav class="chain" aria-label="Decision chain">${items.map(([lab, own, id], i) =>
      `<button data-jump="${id}" class="${p.steps[i] ? 'done' : i === p.now ? 'now' : ''}"><span class="bub">${p.steps[i] ? '✓' : i + 1}</span><span class="lab">${lab}</span><span class="owner">${own}</span></button>`).join('')}</nav>`;
  }

  function sec(id, n, title, src, aside, body, locked) {
    return `<section class="sec ${locked ? 'locked' : ''}" id="${id}"><div class="sec-head"><span class="step-no">${n}</span><div><h2>${esc(title)}</h2>${src ? `<div class="src">${esc(src)}</div>` : ''}</div><span class="aside">${aside || ''}</span></div>${body}</section>`;
  }

  // 1 + 2: Which accounts, Why now (from Account Focus)
  function whichAndWhy(a) {
    const w = a.where;
    if (!w) return sec('s1', 1, 'Which accounts', '', '', '<div class="lockmsg">No Account Focus data for this account.</div>');
    const s = w.scores || {};
    const pos = w.picked ? `Rank ${w.rank} of today's ${cockpit.picks.length}` : w.slot === 'exploration' ? 'Exploration pick' : w.rank ? `Rank ${w.rank} in your book` : 'Not scored yet';
    const card = (k, v, cls) => `<div class="score-card ${cls || ''}"><div class="k">${k}</div><div class="v num">${v == null ? '–' : v}</div><div class="bar"><i style="width:${v || 0}%"></i></div></div>`;
    const decide = a.gate === 'accepted'
      ? `<span class="accepted-note">✓ Accepted${a.decision && a.decision.actor ? ' by ' + esc(a.decision.actor) : ''}</span><button class="btn small ghost" data-act="reopen">Undo</button>`
      : `<button class="btn primary" data-act="accept">Accept account</button><button class="btn" data-act="notnow">Not now</button>${a.gate === 'not_now' ? '<span class="src">You marked this not now.</span>' : ''}`;
    return sec('s1', 1, 'Which accounts', 'From Account Focus', esc(pos), `<div class="sec-body">
        <div class="scores">${card('Priority', s.P, 'p')}${card('Attractiveness', s.A)}${card('Momentum', s.M)}${card('Confidence', s.C)}</div>
        <div class="actions">${decide}</div></div>`)
      + sec('s2', 2, 'Why now', 'From Account Focus, with its evidence', '', `<div class="sec-body">
        <blockquote class="quote">${esc(w.why || 'No cited reason yet.')}</blockquote>
        ${w.action ? `<div class="suggest"><span class="kind ${esc(w.action.kind)}">${esc(w.action.kind)}</span><span>${esc(w.action.title)}</span></div>` : ''}
        ${(w.refs || []).length ? `<div class="refs">${w.refs.map((r) => `<span class="ref">${esc(r)}</span>`).join('')}</div>` : ''}</div>`);
  }

  // Data quality: can the seller trust these records? Freshness, blocks and warnings, per account.
  function qualityPanel(a) {
    const q = a.quality;
    if (!q) return '';
    const parts = [['fresh', q.fresh, 'Fresh'], ['aging', q.aging, 'Aging'], ['stale', q.stale, 'Stale'], ['blocked', q.blocked, 'Blocked']];
    const total = Math.max(1, q.fresh + q.aging + q.stale + q.blocked);
    const bar = parts.filter((x) => x[1]).map(([k, n, l]) => `<i class="qb ${k}" style="flex:${n}" title="${l}: ${n}"></i>`).join('');
    const legend = parts.map(([k, n, l]) => `<span><i class="qb ${k}"></i>${l} <b class="num">${n}</b></span>`).join('');
    const lvl = { block: 'bad', warn: 'warn', info: '' };
    const issues = q.issues.length ? `<ul class="issues">${q.issues.map((i) => `<li><span class="tchip ${lvl[i.level]}">${esc(i.name)}</span> ${esc(i.issue)}<span class="q"> · ${esc(i.action)}</span></li>`).join('')}</ul>` : '<p class="q">No issues on these records.</p>';
    return `<div class="sub" id="quality"><h3>Can you trust the contact data?</h3>
      <p class="hint">Every record passes the same checks before it is scored, whether it came from the CRM or a provider. Fresh means the email was verified or the person engaged in the last ${q.windows.fresh_days} days; stale means more than ${q.windows.stale_days}.</p>
      <div class="qwrap"><div class="qscore"><b class="num">${q.fresh_share}%</b><small>fresh</small></div>
        <div class="qmain"><div class="qbar" role="img" aria-label="${q.fresh} fresh, ${q.aging} aging, ${q.stale} stale, ${q.blocked} blocked of ${total}">${bar}</div><div class="qlegend">${legend}${q.risky_email ? `<span>Risky email <b class="num">${q.risky_email}</b></span>` : ''}</div></div></div>
      <details class="everyone"${q.issues.some((i) => i.level !== 'info') ? ' open' : ''}><summary>Checks on this account (${q.issues.length})</summary>${issues}</details></div>`;
  }

  // Provider waterfall shown on an empty seat: each attempt, then the suggestion (sample data).
  const RESULT = { match: 'verified match', risky: 'catch-all, kept looking', no_match: 'no match', blocked: 'opted out in CRM', in_crm: 'already in CRM', invalid: 'invalid email' };
  function gapCard(a, g, i) {
    const req = a.sourcing && a.sourcing.requests[i];
    const trail = req ? `<div class="trail"><span class="via">Waterfall via ${esc(a.sourcing.orchestrator)}:</span>${req.attempts.map((t) => `<span class="try ${esc(t.result)}" title="${esc(t.detail)}">${esc(t.label)}: ${esc(RESULT[t.result] || t.result)}${t.credits ? ` <i class="cr">${t.credits} cr</i>` : ''}</span>`).join('<span class="arrow">›</span>')}</div>` : '';
    const sg = g.suggestion;
    const dec = sg && (a.suggestions || []).find((x) => x.id === sg.id);
    const added = dec && dec.decision && dec.decision.decision === 'selected';
    const sugg = sg ? `<div class="suggestion" data-id="${esc(sg.id)}">
        <div class="avatar sm">${esc(initials(sg.name))}</div>
        <div><div class="sname">${esc(sg.name)}<span class="q">, ${esc(sg.title)}</span></div>
          <div class="smeta">Found by <b>${esc(sg.provider_label)}</b> · email ${sg.email ? esc(sg.email_status.replace('_', '-')) : 'withheld'} · verified ${esc(sg.verified_on)}</div>
          ${sg.flags.length ? `<div class="flags">${sg.flags.map((f) => `<span class="flag warnflag">${esc(f)}</span>`).join('')}</div>` : ''}</div>
        ${added ? '<span class="decided sel">✓ Added</span>' : '<button class="btn small primary" data-act="add">Add to buying group</button>'}</div>` : '';
    return `<div class="gapcard" style="${rc(g.role)}"><span class="tag">Empty</span><div class="gapbody"><div class="t">${esc(g.label)}${g.second ? ' (2nd)' : ''}</div><div class="l">Look for: ${esc(g.look_for)}</div>
      <div class="p">${esc(sg ? 'Provider suggestion below; or ' + g.path.charAt(0).toLowerCase() + g.path.slice(1) : g.path)}</div>${trail}${sugg}</div></div>`;
  }

  // 3: Who to contact = whether (readiness) -> what (gaps) -> who (recommended)
  function whoToContact(a) {
    if (a.gate !== 'accepted') return sec('s3', 3, 'Who to contact', 'Opens after you accept the account', '', `<div class="lockmsg">This account needs a ${a.template.length}-seat buying group: ${a.template.map((t) => esc(t.label)).join(', ')}.</div>`, true);
    const r = a.whether, e = a.eligibility;
    const merged = e.duplicates.reduce((t, d) => t + d.dropped.length, 0);
    const whether = `<div class="sub" style="border-top:0"><h3>Can you execute?</h3><p class="hint">Readiness counts this account's ${r.seats_required} required seats: engaged counts fully, reachable counts half, empty counts zero.</p>
      <div class="ready"><div class="ring" style="--p:${r.template};--c:${VERDICT_COLOR[r.verdict.level]}"><div class="in"><b class="num">${r.template}</b><small>readiness</small></div></div>
        <div><div class="verdict-t">${esc(r.verdict.text)}</div>
          <div class="compare">${r.seats_engaged} of ${r.seats_required} required seats engaged, ${r.gaps} empty. The old four-role check said <span class="was num">${r.legacy_four_roles}</span>.</div>
          <div class="funnel"><span class="step"><b>${e.found}</b> records found</span>${merged ? `<span class="arrow">›</span><span class="step"><b>${merged}</b> duplicate merged</span>` : ''}${e.suppressed.length ? `<span class="arrow">›</span><span class="step"><b>${e.suppressed.length}</b> can't be contacted</span>` : ''}<span class="arrow">›</span><span class="step"><b>${e.eligible}</b> eligible</span></div>
          ${e.suppressed.length || merged ? `<div class="flags">${e.suppressed.map((x) => `<span class="flag">${esc(x.name)}: ${esc(x.reason)}</span>`).join('')}${e.duplicates.map((d) => `<span class="flag merge">${esc(d.dropped.map((x) => x.name).join(', '))} merged into ${esc(d.kept)}</span>`).join('')}</div>` : ''}
        </div></div></div>`;
    const label = (s) => (a.template.find((t) => t.role === s.role) || {}).label + (s.second ? ' (2nd)' : '');
    const seats = a.slate.map((s) => { const p = a.people.find((x) => x.id === s.person);
      return `<div class="seat ${s.state} ${s.required ? '' : 'optional'}" style="${rc(s.role)}"><div class="role">${esc(label(s))}</div><div class="who">${p ? esc(p.name) : 'Nobody yet'}</div><div class="st">${STATE[s.state]}${s.required ? '' : ', optional'}</div></div>`; }).join('');
    const what = `<div class="sub" id="what"><h3>What is missing?</h3><p class="hint">Each tile is a seat this ${esc(a.segment.label.toLowerCase())} ${esc(a.account.motion.toLowerCase())} deal needs, coloured by role.</p>
      <div class="seats">${seats}</div>
      <div class="legend"><span><i style="background:var(--good)"></i>Engaged in the last 60 days</span><span><i style="background:var(--primary)"></i>Known, reach out</span><span><i style="background:var(--warn)"></i>Confirm who this is</span><span><i style="background:var(--bad)"></i>Empty seat</span></div>
      ${a.what.length ? `<p class="hint">Empty required seats go to contact data providers in order: ${(a.sourcing && a.sourcing.route_costs || []).map((r) => `<b>${esc(r.label)}</b> (${r.credits} cr)`).join(', then ')}. <i>${esc(a.sourcing && a.sourcing.route_reason || '')}.</i> The first verified match stops the search; no match costs nothing. Suggestions are sample data and never change readiness until you add them.</p><div class="gaps">${a.what.map((g, i) => gapCard(a, g, i)).join('')}</div>` : ''}</div>`;
    const counts = a.people.reduce((m, p) => { p.sources.forEach((s) => { m[s] = (m[s] || 0) + 1; }); return m; }, {});
    const NOUN = { crm: ['CRM record', 'CRM records'], call: ['call recording', 'call recordings'], public: ['news item', 'news items'] };
    const found = Object.keys(NOUN).filter((k) => counts[k]).map((k) => `<b>${counts[k]}</b> ${NOUN[k][counts[k] === 1 ? 0 : 1]}`);
    const sc = a.sourcing;
    const prov = sc && sc.empty_seats ? ` Providers found <b>${sc.filled}</b> verified ${sc.filled === 1 ? 'person' : 'people'}${sc.risky ? ` and <b>${sc.risky}</b> risky` : ''} for <b>${sc.empty_seats}</b> empty seat${sc.empty_seats === 1 ? '' : 's'} (${sc.credits} sample credit${sc.credits === 1 ? '' : 's'}${sc.credits_per_filled_seat ? `, ${sc.credits_per_filled_seat} per filled seat` : ''}).` : '';
    const strip = `<div class="source-strip"><span>These people were found in ${found.length > 1 ? found.slice(0, -1).join(', ') + ' and ' + found.slice(-1) : found.join('')}.${prov}</span><button class="linkish" data-sources>See all data sources</button></div>`;
    const who = `<div class="sub" id="who"><h3>Who should you reach first?</h3><p class="hint">Up to ${cockpit.max_recommended} people, in the order to approach them. Every reason links to its evidence.</p>${strip}
      <div class="who">${a.who.map((w) => person(a, w)).join('') || '<div class="lockmsg">Nobody eligible yet. Start with the empty seats above.</div>'}</div>
      <details class="everyone"><summary>See everyone we found (${a.people.length})</summary>${peopleTable(a)}</details></div>`;
    return sec('s3', 3, 'Who to contact', 'Readiness, data quality, gaps and recommended people', `${a.who.length} recommended, ${r.gaps} empty seat${r.gaps === 1 ? '' : 's'}`, whether + qualityPanel(a) + what + who);
  }

  function person(a, w) {
    person.sources = Object.fromEntries(a.people.map((p) => [p.id, p.sources]));
    const st = w.decision || {};
    const sel = st.decision === 'selected', rej = st.decision === 'rejected';
    const swaps = a.people.filter((x) => !x.blocked && !a.who.some((y) => y.person === x.id));
    const claims = w.why_claims || [];
    const qf = ((w.quality && w.quality.flags) || []).filter((f) => f !== w.channel_note);
    const checks = qf.length || w.channel_note ? `<div class="flags">${qf.map((f) => `<span class="flag warnflag">${esc(f)}</span>`).join('')}${w.channel_note ? `<span class="flag infoflag">${esc(w.channel_note)}</span>` : ''}</div>` : '';
    const foundIn = w.provider ? `<span class="src-chip prov">${esc(w.provider)}, sample</span>` : (person.sources[w.person] || []).map((s) => `<span class="src-chip">${esc(SOURCE[s] || s)}</span>`).join('');
    const fresh = w.quality && w.quality.verified_on ? `<span class="fresh ${esc(w.quality.freshness)}">Verified ${esc(w.quality.verified_on)}</span>` : '';
    return `<article class="person ${sel ? 'selected' : ''} ${rej ? 'dropped' : ''}" data-id="${esc(w.person)}" style="${rc(w.role)}">
      <div class="avatar">${esc(initials(w.name))}<span class="n">${esc(w.rank)}</span></div>
      <div>
        <div class="pname">${esc(w.name)}</div>
        <div class="ptitle">${esc(w.title || 'No title on record')}</div>
        <div class="status-row"><span class="rolepill">${esc(w.role_label)}${w.seat ? '' : ', no seat'}</span><span class="state ${esc(w.state)}">${STATE[w.state] || esc(w.state)}</span>${w.path ? `<span class="nextstep">${esc(w.path)}</span>` : ''}
          ${sel ? '<span class="decided sel">✓ Selected</span>' : rej ? `<span class="decided rej">Not now: ${esc(st.reason)}</span>` : ''}</div>
        <div class="found">Found in ${foundIn}${fresh}</div>${checks}
        <div class="why"><details><summary>Why ${esc(w.name.split(' ')[0])}, with ${claims.length} cited reason${claims.length === 1 ? '' : 's'}</summary>
          <ul>${claims.map((c) => `<li>${esc(c.text)}${c.refs.map((r) => `<span class="ref">${esc(r)}</span>`).join('')}</li>`).join('')}</ul></details></div>
        <div class="pacts">
          <button class="btn small ${sel ? '' : 'primary'}" data-act="select" ${sel ? 'disabled' : ''}>${sel ? 'Selected' : 'Select'}</button>
          <select class="btn small" data-act="reject" aria-label="Not now, with a reason"><option value="">Not now…</option>${reasons.map((r) => `<option>${esc(r)}</option>`).join('')}</select>
          ${swaps.length ? `<select class="btn small" data-act="swap" aria-label="Swap for someone else"><option value="">Swap for…</option>${swaps.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}, ${esc(x.role_label || '')}</option>`).join('')}</select>` : ''}
        </div>
      </div>
      <div class="pscore"><b class="num">${w.score == null ? 'New' : w.score}</b><small>${w.score == null ? 'not scored yet' : 'fit score'}</small></div></article>`;
  }

  function peopleTable(a) {
    return `<table><thead><tr><th>Person</th><th>Role</th><th>Found in</th><th>Score</th><th>Status</th></tr></thead><tbody>${a.people.map((p) => `<tr>
      <td><b>${esc(p.name)}</b><br><span class="q">${esc(p.title || 'No title')}</span></td>
      <td>${p.role ? `<span class="rolepill" style="${rc(p.role)}">${esc(p.role_label)}</span>` : '–'}<br><span class="q">${p.role_confidence ? Math.round(p.role_confidence * 100) + '% sure, from ' + esc(p.role_basis) : ''}</span></td>
      <td>${p.sources.map((s) => `<span class="tchip">${esc(SOURCE[s] || s)}</span>`).join('')}</td>
      <td class="num">${p.score == null ? '–' : p.score}${p.caps.length ? `<br><span class="q">${esc(p.caps[0])}</span>` : ''}</td>
      <td>${p.blocked ? `<span class="tchip bad">${esc(p.blocked)}</span>` : a.who.some((w) => w.person === p.id) ? '<span class="tchip acc">Recommended</span>' : p.on_slate ? '<span class="tchip">In buying group</span>' : '<span class="tchip">Eligible</span>'}${p.identity === 'unverified' ? '<span class="tchip warn">Unconfirmed identity</span>' : ''}</td></tr>`).join('')}</tbody></table>`;
  }

  // 4 + 5: What to do next, Execute through GTM Orbit
  function nextAndExecute(a, log) {
    if (a.gate !== 'accepted') return sec('s4', 4, 'What to do next', 'Opens after you accept the account', '', '<div class="lockmsg">Select, swap or set aside the recommended people.</div>', true)
      + sec('s5', 5, 'Execute', 'Through GTM Orbit', '', '<div class="lockmsg">Selected people go to GTM Orbit, which drafts outreach for your approval.</div>', true);
    const rows = a.who.filter((w) => !(w.decision && w.decision.decision === 'rejected')).map((w) => {
      const on = w.decision && w.decision.decision === 'selected';
      const what = w.state === 'keep_warm' ? 'Share the next step' : w.state === 'confirm' ? 'Confirm who this is, then reach out' : (w.path || 'Reach out');
      return `<div class="plan-row"><span class="check ${on ? 'on' : ''}">${on ? '✓' : ''}</span><span><b>${esc(w.name)}</b> <span class="q">${esc(what)}</span></span></div>`; }).join('');
    const h = lastHandoff[a.key];
    const mine = log.filter((l) => l.detail && l.detail.indexOf(a.account.name) === 0 && l.level === 'HUMAN').slice(0, 6);
    const n = a.selected.length;
    return sec('s4', 4, 'What to do next', 'Your plan for this account', `${n} selected`, `<div class="sec-body"><div class="plan">${rows || '<div class="q">Nobody left on the list. Fill an empty seat to continue.</div>'}</div></div>`)
      + sec('s5', 5, 'Execute', 'Through GTM Orbit', '', `<div class="sec-body">
        <div class="send"><button class="btn primary" data-act="orbit" ${n ? '' : 'disabled'}>${n ? `Send ${n} to Orbit` : 'Select someone first'}</button>
        <p>Orbit drafts one message per person using the why-now and the evidence above. Nothing reaches a buyer until you approve it in Orbit.</p></div>
        ${h ? `<div class="note ${h.orbit && h.orbit.status === 'started' ? 'ok' : 'warn'}">${esc(h.orbit ? h.orbit.message : 'Hand-off saved.')}</div>` : ''}
        ${mine.length ? `<div class="log">${mine.map((l) => `<div><b>${esc(String(l.at).replace('T', ' ').slice(0, 16))}</b> ${esc(l.detail.slice(a.account.name.length + 3))}</div>`).join('')}</div>` : ''}</div>`);
  }

  function openSources() { const dlg = $('sources'); try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); } }

  function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 4000); }

  async function select(key, keepScroll) {
    const d = $('detail');
    const scroll = keepScroll ? d.scrollTop : 0;
    current = key;
    try {
      const [a, log] = await Promise.all([api.account(key), api.audit()]);
      a.log = log.filter((l) => l.detail && l.detail.indexOf(a.account.name) === 0);
      if (!a.who) { a.who = []; a.selected = []; a.what = []; }
      const p = progress(a);
      d.innerHTML = `<div class="head"><div><h1>${esc(a.account.name)}</h1>
          <div class="facts"><span class="fact seg">${esc(a.segment.label)}</span><span class="fact">${esc(a.account.motion)}</span>${a.account.employees ? `<span class="fact num">${a.account.employees.toLocaleString()} employees</span>` : '<span class="fact">Employee count unknown</span>'}<span class="fact">${esc(a.account.type)}</span><span class="fact">${a.template.length}-seat buying group</span></div>
          ${a.segment.note ? `<div class="src" style="margin-top:6px">${esc(a.segment.note)}</div>` : ''}</div></div>
        <div class="next"><span class="dot"></span><div class="what">${p.next.text}</div>${p.next.act ? `<button class="btn primary small" data-next="${p.next.act}">${esc(p.next.label)}</button>` : ''}</div>
        ${chain(p)}
        ${whichAndWhy(a)}${whoToContact(a)}${nextAndExecute(a, log)}`;
      wire(a);
      renderList();
      d.scrollTop = scroll;
      try { history.replaceState(null, '', '#' + key); } catch (e) { /* file:// */ }
    } catch (e) { toast(e.message); }
  }

  function act(promise, key) {
    return promise.then(() => api.cockpit()).then((c) => { cockpit = c; return select(key, true); }).catch((e) => toast(e.message));
  }

  function wire(a) {
    const k = a.key, d = $('detail');
    const on = (sel, ev, fn) => d.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, fn));
    const pid = (el) => el.closest('.person, .suggestion').dataset.id;
    const jump = (id) => { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); };
    const doAccept = () => act(api.decideAccount(k, { decision: 'accepted' }).then(() => toast(`Accepted ${a.account.name}. Its buying group is open.`)), k);
    const doOrbit = () => act(api.handoff(k).then((h) => { lastHandoff[k] = h; toast(h.orbit ? h.orbit.message : 'Sent to Orbit'); }), k);
    on('[data-act=accept]', 'click', doAccept);
    on('[data-act=notnow]', 'click', () => act(api.decideAccount(k, { decision: 'not_now' }), k));
    on('[data-act=reopen]', 'click', () => act(api.decideAccount(k, { decision: 'reopened' }), k));
    on('[data-act=select]', 'click', (ev) => act(api.decideContact(k, pid(ev.target), { decision: 'selected' }), k));
    on('[data-act=reject]', 'change', (ev) => { if (ev.target.value) act(api.decideContact(k, pid(ev.target), { decision: 'rejected', reason: ev.target.value }), k); });
    on('[data-act=swap]', 'change', (ev) => { if (ev.target.value) act(api.decideContact(k, pid(ev.target), { decision: 'rejected', reason: 'Swapped', swap_for: ev.target.value }), k); });
    on('[data-act=orbit]', 'click', doOrbit);
    on('[data-act=add]', 'click', (ev) => act(api.decideContact(k, pid(ev.target), { decision: 'selected' }).then(() => toast('Added to the buying group. In production it is written to the CRM and re-checked first.')), k));
    on('[data-sources]', 'click', openSources);
    on('[data-jump]', 'click', (ev) => jump(ev.currentTarget.dataset.jump));
    on('[data-next]', 'click', (ev) => {
      const n = ev.currentTarget.dataset.next;
      if (n === 'accept') doAccept(); else if (n === 'orbit') doOrbit(); else if (n === 'jump-who') jump('who'); else if (n === 'jump-what') jump('what');
    });
  }

  async function start() {
    api = window.BGI_SNAPSHOT ? demoApi(window.BGI_SNAPSHOT) : httpApi();
    try {
      [cockpit, reasons] = await Promise.all([api.cockpit(), api.reasons()]);
      $('today').textContent = 'Data as of ' + new Date(cockpit.as_of + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) + '';
      $('sources-btn').addEventListener('click', openSources);
      $('sources-close').addEventListener('click', () => $('sources').close());
      $('sources').addEventListener('click', (e) => { if (e.target === $('sources')) $('sources').close(); });
      const reset = $('reset');
      if (reset && api.mode && (await api.mode()) === 'live') reset.hidden = true;
      if (reset) reset.addEventListener('click', () => api.reset().then(() => api.cockpit()).then((c) => { cockpit = c; lastHandoff = {}; select(current); toast('Demo reset.'); }));
      const h = location.hash.slice(1);
      select(cockpit.accounts.some((x) => x.key === h) ? h : (cockpit.picks[0] || cockpit.accounts[0].key));
    } catch (e) { $('detail').innerHTML = `<div class="lockmsg">Couldn't load the cockpit: ${esc(e.message)}. Check that the server is running, or open demo/index.html.</div>`; }
  }
  start();
})();
