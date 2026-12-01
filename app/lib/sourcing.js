'use strict';
// Contact sourcing and data quality (docs/SOURCING.md).
//   1. Quality gates: every contact, from the CRM or a provider, is checked the same way.
//   2. Channel rules: the channels a contact may be reached on, by country.
//   3. Waterfall: only for required seats still empty after the CRM pass. Providers are tried in the
//      region's order; the first verified match stops the run; every attempt and credit is recorded.
// Provider results are suggestions. They never change readiness and never reach anyone until a seller adds them.
const { ROLES } = require('./roles');
const { classifyTitle } = require('./classify');

const DAY = 864e5;
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const DEFAULTS = {
  orchestrator: 'Clay (sample)',
  routes: { NA: ['zoominfo', 'demandbase', 'apollo'], EMEA: ['lusha', 'cognism'], APAC: ['zoominfo', 'lusha'] },
  segment_routes: { smb: { NA: ['apollo', 'zoominfo'] }, midmarket: { NA: ['apollo', 'zoominfo', 'demandbase'] } },
  providers: { zoominfo: { label: 'ZoomInfo', credits: 3 }, demandbase: { label: 'Demandbase', credits: 3 }, apollo: { label: 'Apollo', credits: 1 },
    lusha: { label: 'Lusha', credits: 2 }, cognism: { label: 'Cognism', credits: 3 } },
  fresh_days: 90, stale_days: 180, consent_email_countries: ['DE', 'AT', 'CA'],
};
const COUNTRY_NAME = { DE: 'Germany', AT: 'Austria', CA: 'Canada', GB: 'the UK', US: 'the US', NL: 'the Netherlands', AU: 'Australia' };

function settings(data) { return Object.assign({}, DEFAULTS, (data.config && data.config.sourcing) || {}); }

// Freshness of one contact record: when its email was last verified (or the person last engaged).
function freshness(record, today, cfg) {
  const on = [record.last_verified, record.last_engaged].filter(Boolean).sort().pop() || null;
  const days = on ? daysBetween(on, today) : null;
  const level = days == null ? 'unknown' : days <= cfg.fresh_days ? 'fresh' : days <= cfg.stale_days ? 'aging' : 'stale';
  return { verified_on: on, verified_days: days, freshness: level };
}

// Which channels country rules allow for cold outreach, given what the record holds.
function channelRule(country, record, cfg) {
  const needsConsent = (cfg.consent_email_countries || []).includes(country);
  if (needsConsent && !record.consent) {
    return { email_allowed: false, note: `${COUNTRY_NAME[country] || country}: cold email needs prior consent. Call or warm intro only.` };
  }
  return { email_allowed: true, note: null };
}

// Warnings that keep a person recommendable but add a required step.
function qualityFlags(q, emailStatus) {
  const flags = [];
  if (q.freshness === 'stale') flags.push('Re-verify before sending');
  else if (q.freshness === 'aging') flags.push('Re-verify in the next batch');
  if (emailStatus === 'catch_all') flags.push('Catch-all email: one-to-one only');
  if (emailStatus === 'unknown') flags.push('Email unverified: one-to-one only');
  return flags;
}

// Per-account summary for the data quality panel.
function summarize(people, today, cfg) {
  const crm = people.filter((p) => p.crm);
  const count = (f) => crm.filter(f).length;
  const issues = [];
  for (const p of crm) {
    if (p.blocked) issues.push({ person: p.id, name: p.name, level: 'block', issue: p.blocked, action: actionFor(p.blocked) });
    else (p.quality.flags || []).forEach((f) => issues.push({ person: p.id, name: p.name, level: 'warn', issue: f,
      action: /Re-verify/.test(f) ? 'Re-check the email before the first send' : 'Send one-to-one, never in bulk' }));
    if (p.channel_note && !p.blocked) issues.push({ person: p.id, name: p.name, level: 'info', issue: p.channel_note, action: 'Email hidden at hand-off' });
    (p.duplicates || []).forEach((d) => issues.push({ person: p.id, name: p.name, level: 'info', issue: `Duplicate record ${d.name} (${d.id}) shares this email`, action: 'Merged into one person' }));
  }
  const fresh = count((p) => !p.blocked && p.quality.freshness === 'fresh');
  const usable = count((p) => !p.blocked);
  return {
    contacts: crm.length,
    fresh, aging: count((p) => !p.blocked && p.quality.freshness === 'aging'),
    stale: count((p) => !p.blocked && p.quality.freshness === 'stale'),
    blocked: count((p) => !!p.blocked),
    risky_email: count((p) => !p.blocked && ['catch_all', 'unknown'].includes(p.quality.email_status)),
    duplicates: crm.reduce((t, p) => t + (p.duplicates || []).length, 0),
    fresh_share: usable ? Math.round((fresh / usable) * 100) : 0,
    windows: { fresh_days: cfg.fresh_days, stale_days: cfg.stale_days },
    issues,
  };
}
function actionFor(reason) {
  if (/Opted out/.test(reason)) return 'Never contacted; the opt-out wins over any provider data';
  if (/bounced|failed verification/.test(reason)) return 'Find and verify a new address';
  if (/Left the company/.test(reason)) return 'Remove from the buying group; track them at their new company';
  if (/Shared inbox/.test(reason)) return 'Not a person; never recommended';
  return 'Fix the record in the CRM';
}

// Which providers, in which order: by segment first (smaller deals start with the lowest-cost provider), then by region.
function routeFor(region, segment, cfg) {
  const bySegment = cfg.segment_routes && cfg.segment_routes[segment] && cfg.segment_routes[segment][region];
  const keys = (bySegment || cfg.routes[region] || cfg.routes.NA).filter((k) => cfg.providers[k]);
  const reason = bySegment ? 'Smaller deal: lowest-cost provider first, escalate only on a miss'
    : region === 'EMEA' ? 'EMEA: providers built for European data rules'
    : region === 'NA' ? 'Enterprise deal: deepest coverage first, lowest-cost provider as the fallback'
    : 'No provider is strong everywhere; the waterfall closes part of the gap';
  return { keys, reason };
}

// Waterfall for every required seat that is still empty. Mutates the gap seats: adds .suggestion.
function waterfall(account, seats, people, data, cfg, segment) {
  const region = account.region || 'NA';
  const country = account.country || 'US';
  const plan = routeFor(region, segment, cfg);
  const route = plan.keys;
  const pool = (data.providers || []).filter((r) => r.account === account.key);
  const used = new Set();
  const crmByEmail = new Map(people.filter((p) => p.crm && p.email).map((p) => [p.email.toLowerCase(), p]));
  (people || []).forEach((p) => (p.duplicates || []).forEach((d) => d.email && !crmByEmail.has(d.email.toLowerCase()) && crmByEmail.set(d.email.toLowerCase(), p)));
  const requests = [];
  for (const seat of seats.filter((s) => s.required && s.state === 'gap')) {
    const attempts = [];
    let match = null, risky = null;
    for (const key of route) {
      const prov = cfg.providers[key];
      const hit = pool.find((r) => r.provider === key && !used.has(r) && classifyTitle(r.title).role === seat.role);
      if (!hit) { attempts.push({ provider: key, label: prov.label, result: 'no_match', credits: 0, detail: 'No one in this role' }); continue; }
      used.add(hit);
      const credits = prov.credits || 1;
      const inCrm = hit.email && crmByEmail.get(hit.email.toLowerCase());
      if (inCrm && inCrm.blocked) {
        attempts.push({ provider: key, label: prov.label, result: 'blocked', credits, detail: `${hit.name}: ${inCrm.blocked} in the CRM. The CRM wins; provider record ignored` });
        continue;
      }
      if (inCrm) { attempts.push({ provider: key, label: prov.label, result: 'in_crm', credits, detail: `${hit.name} is already in the CRM` }); continue; }
      if (hit.email_status === 'invalid' || !hit.email) { attempts.push({ provider: key, label: prov.label, result: 'invalid', credits, detail: `${hit.name}: email failed verification` }); continue; }
      if (hit.email_status !== 'valid') {
        attempts.push({ provider: key, label: prov.label, result: 'risky', credits, detail: `${hit.name}: catch-all email, kept looking` });
        if (!risky) risky = { hit, key };
        continue;
      }
      attempts.push({ provider: key, label: prov.label, result: 'match', credits, detail: `${hit.name}: verified email` });
      match = { hit, key };
      break;
    }
    const pick = match || risky;
    let suggestion = null;
    if (pick) {
      const r = pick.hit, t = classifyTitle(r.title), rule = channelRule(r.country || country, r, cfg);
      const channels = [];
      if (rule.email_allowed) channels.push('email');
      channels.push('phone', 'intro');
      suggestion = {
        id: `PRV-${pick.key}-${slug(r.name)}`, name: r.name, title: r.title, role: seat.role, role_label: ROLES[seat.role].label,
        seniority: t.seniority, provider: pick.key, provider_label: cfg.providers[pick.key].label, via: cfg.orchestrator,
        email: rule.email_allowed ? r.email : null, email_status: r.email_status, verified_on: r.as_of, country: r.country || country,
        channels, channel_note: rule.note, verified: !!match,
        flags: qualityFlags({ freshness: 'fresh' }, r.email_status).concat(rule.note ? [rule.note] : []),
        next_step: 'Add to the buying group, then it is written to the CRM and re-checked',
      };
      seat.suggestion = suggestion;
    }
    requests.push({ role: seat.role, label: ROLES[seat.role].label, second: !!seat.second, attempts,
      outcome: match ? 'matched' : risky ? 'risky' : 'no_match', suggestion: suggestion ? suggestion.id : null,
      credits: attempts.reduce((t, a) => t + a.credits, 0) });
  }
  const filled = requests.filter((q) => q.outcome === 'matched').length;
  const credits = requests.reduce((t, q) => t + q.credits, 0);
  return {
    region, country, segment: segment || null, orchestrator: cfg.orchestrator, route: route.map((k) => cfg.providers[k].label),
    route_reason: plan.reason,
    route_costs: route.map((k) => ({ label: cfg.providers[k].label, credits: cfg.providers[k].credits || 1 })),
    requests,
    empty_seats: requests.length,
    filled,
    risky: requests.filter((q) => q.outcome === 'risky').length,
    credits,
    credits_per_filled_seat: filled ? Math.round((credits / filled) * 10) / 10 : null,
    sample: true,
  };
}

module.exports = { settings, freshness, channelRule, qualityFlags, summarize, waterfall, routeFor, DEFAULTS };
