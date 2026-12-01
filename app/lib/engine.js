'use strict';
// Buying Group Intelligence engine: discover -> resolve -> classify -> verify -> permit -> score -> slate -> source gaps.
// Deterministic: the same inputs always give the same slate. No network calls.
const { ROLES, LEVELS, ORDER, templateFor } = require('./roles');
const { classifyTitle, BEHAVIOR } = require('./classify');
const sourcing = require('./sourcing');

const DAY = 864e5;
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();

// Factor weights by segment (each column sums to 100). Mid-market sits between SMB and enterprise.
const WEIGHTS = {
  smb:        { role_fit: 20, authority: 15, engagement: 30, relevance: 15, reachability: 15, timing: 5 },
  enterprise: { role_fit: 20, authority: 25, engagement: 15, relevance: 20, reachability: 10, timing: 10 },
};
WEIGHTS.midmarket = Object.fromEntries(Object.keys(WEIGHTS.smb).map((k) => [k, (WEIGHTS.smb[k] + WEIGHTS.enterprise[k]) / 2]));
WEIGHTS.strategic = WEIGHTS.enterprise;

const ENGAGED_DAYS = 60;      // same window as Account Focus Readiness
const MAX_RECOMMENDED = 4;    // WHO: up to four people to act on now
const SHARED_INBOX = /^(info|sales|admin|support|service|contact|hello|team|office|billing|accounts|help|noreply|no-reply)@/i;
const MIN_ROLE_CONF = 0.6;
const RESCUE_WARM_DAYS = 30;  // in a renewal rescue, a contact silent longer than this is not warm
const VERSION = 'bgi_v0.3';
const UNVERIFIED_CAP = 60;

// ---------- 1. Discover: every candidate from CRM, call speakers and public signals ----------
function parseSpeaker(s) {
  // "Dana Whitfield, CFO" | '"Chris M." (not matched to a CRM contact)'
  const raw = String(s || '');
  const quoted = raw.match(/"([^"]+)"/);
  if (quoted) return { name: quoted[1], title: null };
  const i = raw.indexOf(',');
  return i < 0 ? { name: raw.trim(), title: null } : { name: raw.slice(0, i).trim(), title: raw.slice(i + 1).trim() };
}

function discover(account, data) {
  const out = [];
  for (const c of data.contacts.filter((x) => x.account === account.key)) {
    out.push({ source: 'crm', tier: 2, name: c.name, title: c.title, crm: c });
  }
  for (const s of data.signals.filter((x) => x.account === account.key)) {
    if (s.source === 'Gong' && s.speaker && s.speaker_side === 'customer') {
      const sp = parseSpeaker(s.speaker);
      out.push({ source: 'call', tier: 1, name: sp.name, title: sp.title, matched: !!s.speaker_matched, signal: s });
    }
    if (s.source === 'Public' && s.exec_name) {
      const m = String(s.text).match(/(?:names|appoints)\s+.+?\s+(?:as\s+)?(Chief [A-Za-z ]+?Officer|[A-Z]{3,4})\b/);
      out.push({ source: 'public', tier: 4, name: s.exec_name, title: m ? m[1] : null, signal: s, new_exec: true });
    }
  }
  return out;
}

// ---------- 2. Resolve: merge candidates into one person each ----------
function resolve(candidates) {
  const people = [];
  const byName = new Map();
  const add = (c) => {
    const p = { name: c.name, title: c.title || null, sources: new Set([c.source]), crm: c.crm || null, calls: [], public: [], identity: 'verified', identity_note: null, duplicates: [] };
    people.push(p); byName.set(norm(c.name), p); return p;
  };
  // CRM first so other sources attach to the CRM record. Records sharing an email are one person:
  // keep the one with an AE-assigned role and the latest engagement, and note the duplicate.
  const byEmail = new Map();
  const crm = candidates.filter((x) => x.source === 'crm').slice()
    .sort((a, b) => (!!b.crm.role - !!a.crm.role) || String(b.crm.last_engaged || '').localeCompare(String(a.crm.last_engaged || '')));
  for (const c of crm) {
    const email = String(c.crm.email || '').toLowerCase();
    const same = email && byEmail.get(email);
    if (same) { same.duplicates.push({ id: c.crm.id, name: c.name, email: c.crm.email }); continue; }
    const p = add(c);
    if (email) byEmail.set(email, p);
  }
  for (const c of candidates.filter((x) => x.source !== 'crm')) {
    let p = byName.get(norm(c.name));
    if (!p && c.source === 'call' && !c.matched) {
      // fuzzy: "Chris M." -> a CRM contact with the same first name and last initial
      const [f, l] = norm(c.name).split(' ');
      const hits = people.filter((x) => { const [pf, pl] = norm(x.name).split(' '); return pf === f && pl && l && pl[0] === l[0]; });
      if (hits.length === 1) {
        p = hits[0]; p.identity = 'unverified';
        p.identity_note = `Call speaker "${c.name}" probably matches ${p.name}; confirm before outreach`;
      }
    }
    if (!p) {
      p = add(c);
      if (c.source === 'call' && !c.matched) { p.identity = 'unverified'; p.identity_note = `Call speaker "${c.name}" not matched to any contact`; }
      if (c.source === 'public') p.identity_note = 'Found in public news; not yet in CRM';
    }
    p.sources.add(c.source);
    if (!p.title && c.title) p.title = c.title;
    if (c.source === 'call') p.calls.push(c.signal);
    if (c.source === 'public') { p.public.push(c.signal); if (c.new_exec) p.new_exec_date = c.signal.date; }
  }
  return people;
}

// ---------- 3-6. Classify, verify, permit ----------
function profile(p, today, cfg, account) {
  const t = classifyTitle(p.title);
  let role = t.role, conf = t.confidence, basis = t.basis;
  if (p.crm && p.crm.role) { role = p.crm.role; conf = 0.95; basis = 'assigned by the AE in Salesforce'; }
  // behavior on calls: confirms a role, or sets it when the title says little
  const said = p.calls.map((s) => BEHAVIOR[s.type]).filter(Boolean);
  if (said.length) {
    if (said.includes(role)) conf = Math.min(1, conf + 0.05);
    else if (conf < 0.7) { role = said[0]; conf = 0.7; basis = 'what they said on calls'; }
  }
  const lastCall = p.calls.map((s) => s.date).sort().pop() || null;
  const lastEngaged = [p.crm && p.crm.last_engaged, lastCall].filter(Boolean).sort().pop() || null;
  const engagedDays = lastEngaged ? daysBetween(lastEngaged, today) : null;
  const email = p.crm ? p.crm.email : null;
  // Evidence IDs for every fact about this person: the CRM record, each call segment, each news item.
  const crmRef = p.crm ? 'SFDC-' + p.crm.id : null;
  const evidence = [crmRef].concat(p.calls.map((s) => s.ref), p.public.map((s) => s.ref)).filter(Boolean);

  // Quality gates (docs/SOURCING.md): blocking reasons first, then warnings that add a required step.
  let blocked = null;
  if (p.crm && p.crm.opted_out) blocked = 'Opted out of email';
  else if (p.crm && p.crm.left_company) blocked = 'Left the company';
  else if (email && SHARED_INBOX.test(email)) blocked = 'Shared inbox, not a person';
  else if (p.crm && p.crm.email_bounced) blocked = 'Email bounced';
  else if (p.crm && p.crm.email_status === 'invalid') blocked = 'Email failed verification';
  else if (!p.title && !email) blocked = 'Record incomplete (no title or email)';
  const fresh = p.crm ? sourcing.freshness(p.crm, today, cfg) : { verified_on: null, verified_days: null, freshness: 'unknown' };
  const emailStatus = p.crm ? (p.crm.email_status || (email ? 'unknown' : null)) : null;
  const rule = sourcing.channelRule((p.crm && p.crm.country) || account.country || 'US', p.crm || {}, cfg);
  const channels = [];
  if (email && !(p.crm && p.crm.opted_out) && rule.email_allowed) channels.push('email');
  if (p.crm && !p.crm.do_not_call) channels.push('phone');
  if (!email || !rule.email_allowed) channels.push('intro');
  const quality = Object.assign({ email_status: emailStatus, source: p.crm ? 'CRM' : p.sources.has('public') ? 'Public news' : 'Call recording' }, fresh);
  quality.flags = p.crm && !blocked ? sourcing.qualityFlags(fresh, emailStatus) : [];

  return Object.assign(p, {
    id: p.crm ? p.crm.id : 'NEW-' + norm(p.name).replace(/ /g, '-'),
    sources: Array.from(p.sources),
    role, role_confidence: +conf.toFixed(2), role_basis: basis,
    function: t.function, seniority: t.seniority,
    last_engaged: lastEngaged, engaged_days: engagedDays,
    engaged: engagedDays != null && engagedDays <= ENGAGED_DAYS,
    email, channels, blocked, crm_ref: crmRef, evidence,
    quality, channel_note: email && !rule.email_allowed ? rule.note : null, email_withheld: !!email && !rule.email_allowed,
  });
}

// ---------- 7. Score ----------
function authorityFor(p, segKey) {
  if (!p.seniority) return 0.3;
  let ideal = LEVELS.indexOf(ROLES[p.role] ? ROLES[p.role].ideal : 'DIR');
  if (segKey === 'smb') ideal = Math.min(ideal + 1, LEVELS.length - 1); // smaller company: the decider sits higher
  const gap = Math.abs(LEVELS.indexOf(p.seniority) - ideal);
  return Math.max(0, 1 - 0.25 * gap);
}

function score(p, segKey, today) {
  const w = WEIGHTS[segKey];
  const d = p.engaged_days;
  const engagement = d == null ? 0 : d <= 30 ? 1 : d <= ENGAGED_DAYS ? 0.7 : d <= 120 ? 0.3 : 0;
  const strengths = p.calls.map((s) => s.strength || 0.5).concat(p.public.map((s) => s.strength || 0.6));
  const relevance = strengths.length ? Math.max(...strengths) : 0;
  // An email withheld by a country rule still leaves the phone: reachable, but less so.
  const reach = p.email_withheld ? (p.channels.includes('phone') ? 0.4 : 0.2)
    : (p.email ? 0.7 : 0) + (p.channels.includes('phone') && p.email ? 0.3 : 0) + (!p.email && p.sources.includes('public') ? 0.2 : 0);
  const newDays = p.new_exec_date ? daysBetween(p.new_exec_date, today) : null;
  const timing = newDays != null && newDays <= 90 ? 1 : 0;
  const factors = {
    role_fit: p.role_confidence, authority: authorityFor(p, segKey), engagement, relevance, reachability: Math.min(1, reach), timing,
  };
  let total = 0;
  for (const k of Object.keys(w)) total += w[k] * factors[k];
  total = Math.round(total);
  const caps = [];
  if (p.identity === 'unverified' && total > UNVERIFIED_CAP) { total = UNVERIFIED_CAP; caps.push('Capped at 60 until identity is confirmed'); }
  return { score: total, factors: Object.fromEntries(Object.entries(factors).map(([k, v]) => [k, +v.toFixed(2)])), caps };
}

// ---------- Compose: reasons as claims, each with the evidence IDs it rests on ----------
// Scripted wording by default. A model may supply extra claims through
// hooks.composeWhy or data.drafts; every claim still goes through validate().
function compose(p, account, data, hooks) {
  const roleRef = p.role_basis === 'what they said on calls' ? p.calls.map((s) => s.ref)
    : p.crm_ref ? [p.crm_ref] : p.evidence.slice(0, 1);
  const engRef = p.calls.length && p.last_engaged === p.calls.map((s) => s.date).sort().pop() ? [p.calls.map((s) => s.ref).pop()] : p.crm_ref ? [p.crm_ref] : [];
  const claims = [{ text: `${ROLES[p.role] ? ROLES[p.role].label : p.role} (${p.role_basis})`, refs: roleRef }];
  if (p.last_engaged) claims.push({ text: `${p.engaged ? 'engaged' : 'last engaged'} ${p.engaged_days} days ago`, refs: engRef });
  else if (p.crm_ref) claims.push({ text: 'never engaged', refs: [p.crm_ref] });
  const spoke = p.calls.filter((s) => s.type)[0];
  if (spoke) claims.push({ text: `said on a call (${spoke.type.toLowerCase()}): ${spoke.text}`, refs: [spoke.ref] });
  if (p.new_exec_date) claims.push({ text: `new in role since ${p.new_exec_date}`, refs: p.public.map((s) => s.ref) });
  if (p.identity_note) claims.push({ text: p.identity_note, refs: p.evidence.filter((r) => r !== p.crm_ref).slice(0, 1).concat(p.crm_ref && !p.calls.length && !p.public.length ? [p.crm_ref] : []) });
  for (const d of (data.drafts || []).filter((x) => x.account === account.key && x.person === p.id)) claims.push({ text: d.text, refs: d.refs || [], drafted: true });
  if (hooks && hooks.composeWhy) {
    const extra = hooks.composeWhy(p, account, claims);
    if (Array.isArray(extra)) extra.forEach((c) => claims.push({ text: String(c.text || ''), refs: c.refs || [], drafted: true }));
  }
  return claims;
}

// ---------- Validate: keep a claim only if every evidence ID it cites is known for this account ----------
function validate(claims, known) {
  const kept = [], removed = [];
  for (const c of claims) {
    const ok = c.text && c.refs.length && c.refs.every((r) => known.has(r));
    (ok ? kept : removed).push(c);
  }
  return { kept, removed };
}

// ---------- 8. Slate ----------
function buildSlate(account, people, tpl) {
  const used = new Set();
  const permitted = people.filter((p) => !p.blocked);
  const warmDays = tpl.motion === 'rescue' ? RESCUE_WARM_DAYS : ENGAGED_DAYS;
  const warm = (p) => p.engaged_days != null && p.engaged_days <= warmDays;
  // The intro path: a warm champion; else anyone engaged in the window; else the best-placed known contact (CRM, VP or above).
  const byScore = (a, b) => b.score - a.score;
  const warmChampion = permitted.filter((p) => p.role === 'champion' && warm(p)).sort(byScore)[0]
    || permitted.filter((p) => warm(p) && p.identity === 'verified').sort(byScore)[0]
    || (tpl.motion !== 'rescue' && permitted.filter((p) => p.crm && ['VP', 'C', 'DIR'].includes(p.seniority)).sort(byScore)[0]) || null;
  const seats = [];
  // required seats first, then optional
  const ordered = tpl.seats.map((s, i) => Object.assign({ idx: i }, s)).sort((a, b) => (b.required - a.required) || (a.idx - b.idx));
  for (const seat of ordered) {
    const pick = permitted
      .filter((p) => p.role === seat.role && p.role_confidence >= MIN_ROLE_CONF && !used.has(p.id))
      .sort((a, b) => b.score - a.score)[0];
    if (pick) {
      used.add(pick.id);
      const state = pick.identity === 'unverified' ? 'confirm' : warm(pick) ? 'keep_warm' : 'reach_out';
      let path = null;
      if (state === 'confirm') path = 'Confirm identity before outreach';
      if (state === 'reach_out') {
        if (tpl.motion === 'rescue' && pick.role === 'champion' && pick.last_engaged) path = `Re-engage now: silent ${pick.engaged_days} days`;
        else if (warmChampion && warmChampion.id !== pick.id) path = `Intro via ${warmChampion.name}`;
        else if (pick.channels.includes('email')) path = 'Direct email';
        else if (pick.email_withheld) path = 'Call or warm intro (country rules)';
        else path = 'Find a verified email (provider step)';
      }
      seats.push({ role: seat.role, required: seat.required, second: !!seat.second, note: seat.note || null, state, person: pick.id, path });
    } else if (seat.required) {
      seats.push({
        role: seat.role, required: true, second: !!seat.second, note: seat.note || null, state: 'gap', person: null,
        look_for: ROLES[seat.role].look_for,
        path: warmChampion ? `Ask ${warmChampion.name} who this is` : 'Search call participants and meeting invites',
      });
    }
  }
  // order: warm people first, then the motion's order, people before gaps
  const rank = ORDER[tpl.motion];
  const stateRank = { keep_warm: 0, confirm: 1, reach_out: 1, gap: 2 };
  seats.sort((a, b) => (a.state === 'keep_warm' && a.role === 'champion' ? -1 : 0) - (b.state === 'keep_warm' && b.role === 'champion' ? -1 : 0)
    || (stateRank[a.state] === 2) - (stateRank[b.state] === 2)
    || rank.indexOf(a.role) - rank.indexOf(b.role) || (a.second - b.second));
  seats.forEach((s, i) => { s.order = i + 1; });
  return seats;
}

// WHETHER: can the seller execute? Thresholds follow Account Focus (Readiness < 40 routes to Multithread).
function verdict(r) {
  if (r.template >= 60) return { level: 'ready', text: 'Can execute: the people who decide are reachable' };
  if (r.template >= 40) return { level: 'partial', text: 'Can start, but key seats are thin' };
  return { level: 'not_ready', text: 'Not yet: multithread before pushing the deal' };
}

// Readiness on Account Focus's math (engaged 1, mapped 0.5, missing 0)
function readiness(seats, people) {
  const req = seats.filter((s) => s.required);
  const pts = req.reduce((t, s) => t + (s.state === 'keep_warm' ? 1 : s.state === 'gap' ? 0 : 0.5), 0);
  const template = Math.round((pts / Math.max(req.length, 1)) * 100);
  // legacy: the four fixed roles, from CRM-assigned roles only
  const four = ['economic_buyer', 'champion', 'technical_evaluator', 'executive_sponsor'];
  const crm = people.filter((p) => p.crm && !p.blocked);
  const legacyPts = four.reduce((t, r) => {
    const hit = crm.filter((p) => p.crm.role === r);
    return t + (hit.some((p) => p.engaged) ? 1 : hit.length ? 0.5 : 0);
  }, 0);
  return { template, legacy_four_roles: Math.round((legacyPts / 4) * 100), seats_required: req.length,
    seats_engaged: req.filter((s) => s.state === 'keep_warm').length, gaps: req.filter((s) => s.state === 'gap').length };
}

function runAccount(account, data, opts = {}) {
  const today = opts.today || data.config.demo_today;
  const tpl = templateFor(account, Object.assign({ aiDeal: account.ai_deal }, opts));
  const cfg = sourcing.settings(data);
  const candidates = discover(account, data);
  const people = resolve(candidates).map((p) => profile(p, today, cfg, account));
  // Evidence known for this account: its CRM records and its signals. A claim citing anything else is removed.
  const known = new Set(data.contacts.filter((c) => c.account === account.key).map((c) => 'SFDC-' + c.id)
    .concat(data.signals.filter((s) => s.account === account.key).map((s) => s.ref)));
  const removed = [];
  let claimCount = 0;
  for (const p of people) {
    if (p.blocked) continue;
    Object.assign(p, score(p, tpl.segment.key, today));
    const v = validate(compose(p, account, data, opts.hooks), known);
    claimCount += v.kept.length + v.removed.length;
    v.removed.forEach((c) => removed.push({ person: p.name, text: c.text, refs: c.refs }));
    p.why_claims = v.kept;
    p.why = v.kept.map((c) => c.text).join(' · ');
  }
  const seats = buildSlate(account, people, tpl);
  const ready = readiness(seats, people);
  // Empty required seats go to the provider waterfall. Suggestions never change readiness.
  const sourced = sourcing.waterfall(account, seats, people, data, cfg, tpl.segment.key);
  const quality = sourcing.summarize(people, today, cfg);
  // WHO: up to four people to act on now, in slate order. If fewer seats are filled, add the best
  // remaining eligible people as connectors: they hold no seat but can open the door to one.
  const cap = opts.maxRecommended || MAX_RECOMMENDED;
  const recommended = seats.filter((s) => s.person).slice(0, cap)
    .map((s) => ({ person: s.person, role: s.role, state: s.state, path: s.path, seat: true }));
  const firstGap = seats.find((s) => s.state === 'gap');
  people.filter((p) => !p.blocked && !recommended.some((r) => r.person === p.id) && p.score != null)
    .sort((a, b) => b.score - a.score).slice(0, Math.max(0, cap - recommended.length))
    .forEach((p) => recommended.push({ person: p.id, role: p.role, state: 'connector', seat: false,
      path: firstGap ? `Ask who the ${ROLES[firstGap.role].label.toLowerCase()} is` : 'Keep in the loop' }));
  recommended.forEach((r, i) => { r.rank = i + 1; });
  const af = (data.accountFocus && data.accountFocus.accounts[account.key]) || null;
  const picks = (data.accountFocus && data.accountFocus.picks) || [];
  return {
    where: af ? Object.assign({ picked: picks.includes(account.key), source: 'Account Focus ' + data.accountFocus.version + ' · ' + data.accountFocus.as_of }, af) : null,
    whether: Object.assign({ verdict: verdict(ready) }, ready),
    what: seats.filter((s) => s.required && s.state === 'gap').map((s) => ({ role: s.role, label: ROLES[s.role].label, second: s.second, look_for: s.look_for, path: s.path, suggestion: s.suggestion || null })),
    who: recommended,
    eligibility: {
      found: people.length + people.reduce((t, p) => t + p.duplicates.length, 0),
      eligible: people.filter((p) => !p.blocked).length,
      suppressed: people.filter((p) => p.blocked).map((p) => ({ id: p.id, name: p.name, reason: p.blocked })),
      duplicates: people.filter((p) => p.duplicates.length).map((p) => ({ kept: p.name, id: p.id, dropped: p.duplicates })),
    },
    account: { key: account.key, name: account.name, employees: account.employees, type: account.type, motion: account.motion, industry: account.industry, region: account.region || null, country: account.country || null },
    segment: tpl.segment, motion: tpl.motion,
    template: tpl.seats.map((s) => ({ role: s.role, label: ROLES[s.role].label, required: s.required, second: !!s.second })),
    slate: seats,
    people: people.map((p) => ({
      id: p.id, name: p.name, title: p.title, role: p.role, role_label: ROLES[p.role] ? ROLES[p.role].label : null,
      role_confidence: p.role_confidence, role_basis: p.role_basis, seniority: p.seniority, function: p.function,
      sources: p.sources, identity: p.identity, identity_note: p.identity_note, last_engaged: p.last_engaged, engaged: p.engaged,
      email: p.email, channels: p.channels, blocked: p.blocked, score: p.score == null ? null : p.score, factors: p.factors || null,
      caps: p.caps || [], why: p.why || null, why_claims: p.why_claims || [], evidence: p.evidence, on_slate: seats.some((s) => s.person === p.id),
      quality: p.quality, channel_note: p.channel_note,
    })).sort((a, b) => (a.blocked ? 1 : 0) - (b.blocked ? 1 : 0) || (b.score || 0) - (a.score || 0)),
    readiness: ready,
    quality,
    sourcing: sourced,
    validation: { claims: claimCount, removed },
    stages: { discovered: candidates.length, people: people.length },
  };
}

function runAll(data, opts = {}) {
  const today = opts.today || data.config.demo_today;
  const accounts = data.accounts.map((a) => runAccount(a, data, opts));
  const at = (n) => today + 'T06:10:0' + n + 'Z';
  const sum = (f) => accounts.reduce((t, a) => t + f(a), 0);
  const audit = [
    { at: at(0), actor: 'bgi', event: 'RUN_STARTED', detail: `${accounts.length} accounts · ${VERSION} · model ${opts.model || data.config.model || 'scripted'}` },
    { at: at(1), actor: 'bgi', event: 'DISCOVER', detail: `${sum((a) => a.stages.discovered)} candidate records from Salesforce, call speakers and public news` },
    { at: at(2), actor: 'bgi', event: 'RESEARCH', detail: `${sum((a) => a.stages.people)} people · ${sum((a) => a.eligibility.suppressed.length)} suppressed · ${sum((a) => a.eligibility.duplicates.length)} duplicate emails merged` },
    { at: at(3), actor: 'bgi', event: 'COMPOSE', detail: `${sum((a) => a.slate.length)} seats · ${sum((a) => a.what.length)} gaps · ${sum((a) => a.who.length)} recommended` },
    { at: at(3), actor: 'bgi', event: 'DATA_QUALITY', detail: `${sum((a) => a.quality.fresh)} fresh · ${sum((a) => a.quality.aging)} aging · ${sum((a) => a.quality.stale)} stale · ${sum((a) => a.quality.blocked)} blocked · ${sum((a) => a.quality.risky_email)} risky emails` },
    { at: at(3), actor: 'bgi', event: 'SOURCE_GAPS', detail: `${sum((a) => a.sourcing.empty_seats)} empty required seats sent to the sample provider waterfall · ${sum((a) => a.sourcing.filled)} verified · ${sum((a) => a.sourcing.risky)} risky only · ${sum((a) => a.sourcing.credits)} sample credits` },
    { at: at(4), actor: 'bgi', event: 'VALIDATE', detail: `${sum((a) => a.validation.claims)} claims checked · ${sum((a) => a.validation.removed.length)} removed` },
  ];
  accounts.forEach((a) => a.validation.removed.forEach((r) => audit.push({ at: at(5), actor: 'validator', event: 'CLAIM_REMOVED', level: 'WARN',
    detail: `${a.account.name} · ${r.person}: "${r.text}" · ${r.refs.length ? 'unknown evidence ' + r.refs.join(', ') : 'no evidence ID'}` })));
  return {
    version: VERSION, as_of: today, model: opts.model || data.config.model || 'scripted',
    owner: data.config.owner || null,
    today,
    max_recommended: opts.maxRecommended || MAX_RECOMMENDED,
    picks: (data.accountFocus && data.accountFocus.picks) || [],
    weights: WEIGHTS,
    sourcing: { orchestrator: sourcing.settings(data).orchestrator, routes: sourcing.settings(data).routes, segment_routes: sourcing.settings(data).segment_routes, providers: sourcing.settings(data).providers,
      fresh_days: sourcing.settings(data).fresh_days, stale_days: sourcing.settings(data).stale_days, sample: true },
    accounts,
    audit,
  };
}

if (typeof module !== 'undefined') module.exports = { runAccount, runAll, discover, resolve, validate, WEIGHTS, parseSpeaker, MAX_RECOMMENDED, VERSION };
