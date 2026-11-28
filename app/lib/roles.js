'use strict';
// Role library, segment templates and motion adjustments.
// A template is a list of seats; the slate fills each seat with one person or a gap card.

const ROLES = {
  economic_buyer:      { label: 'Economic buyer',      job: 'Owns the budget, signs',                    look_for: 'CFO, VP Finance, Controller or the budget-owning VP (owner or CEO in SMB)', ideal: 'C' },
  executive_sponsor:   { label: 'Executive sponsor',   job: 'Owns the business outcome, breaks ties',    look_for: 'COO, CIO, CRO or the SVP of the line of business', ideal: 'C' },
  champion:            { label: 'Champion',            job: 'Feels the pain, sells internally',          look_for: 'Director, Head of or Senior Manager in the team that feels the problem', ideal: 'DIR' },
  technical_evaluator: { label: 'Technical evaluator', job: 'Judges fit, integration, architecture',     look_for: 'IT Director, Enterprise Architect or Head of Engineering', ideal: 'DIR' },
  end_user_lead:       { label: 'End-user lead',       job: 'Runs the team that will use it every day',  look_for: 'Manager or Team Lead of the people who will use it', ideal: 'MGR' },
  implementer_admin:   { label: 'Implementer / admin', job: 'Sets it up and runs it',                    look_for: 'Systems admin, RevOps, IT operations or Business Systems analyst', ideal: 'IC' },
  procurement:         { label: 'Procurement',         job: 'Runs the vendor process, terms and price',  look_for: 'Procurement Manager or Strategic Sourcing lead', ideal: 'MGR' },
  security_risk:       { label: 'Security and risk',   job: 'Security review, data and AI governance',   look_for: 'CISO, Security Manager or GRC lead', ideal: 'DIR' },
  legal:               { label: 'Legal',               job: 'Contract and data terms',                   look_for: 'Commercial Counsel or Legal Operations', ideal: 'DIR' },
};

const LEVELS = ['IC', 'MGR', 'DIR', 'VP', 'C'];

// Employee bands. A CRM segment field, when present, wins over the band.
const SEGMENTS = [
  { key: 'smb',        label: 'SMB',        max: 199 },
  { key: 'midmarket',  label: 'Mid-market', max: 999 },
  { key: 'enterprise', label: 'Enterprise', max: 9999 },
  { key: 'strategic',  label: 'Strategic',  max: Infinity },
];

const R = (role, required = true, extra = {}) => Object.assign({ role, required }, extra);

// New-logo templates. Slate size = number of seats.
const TEMPLATES = {
  smb:        [R('economic_buyer'), R('champion'), R('technical_evaluator'), R('end_user_lead'), R('implementer_admin')],
  midmarket:  [R('economic_buyer'), R('executive_sponsor'), R('champion'), R('technical_evaluator'), R('end_user_lead'), R('procurement')],
  enterprise: [R('economic_buyer'), R('executive_sponsor'), R('champion'), R('technical_evaluator'), R('end_user_lead'), R('procurement'), R('security_risk')],
  strategic:  [R('economic_buyer'), R('executive_sponsor'), R('champion'), R('champion', true, { second: true }), R('technical_evaluator'),
               R('end_user_lead'), R('procurement'), R('security_risk'), R('legal')],
};

// Order of approach by motion: lower = earlier. Warm people still go first (see slate.js).
const ORDER = {
  new_logo: ['champion', 'end_user_lead', 'executive_sponsor', 'economic_buyer', 'technical_evaluator', 'implementer_admin', 'procurement', 'security_risk', 'legal'],
  expand:   ['champion', 'executive_sponsor', 'economic_buyer', 'technical_evaluator', 'end_user_lead', 'implementer_admin', 'security_risk', 'procurement', 'legal'],
  rescue:   ['executive_sponsor', 'champion', 'implementer_admin', 'end_user_lead', 'economic_buyer', 'technical_evaluator', 'procurement', 'security_risk', 'legal'],
};

function motionKey(motion) {
  const m = String(motion || '').toLowerCase();
  if (m.includes('renewal') || m.includes('rescue')) return 'rescue';
  if (m.includes('expan')) return 'expand';
  return 'new_logo';
}

function segmentFor(account) {
  if (account.segment) {
    const s = SEGMENTS.find((x) => x.key === String(account.segment).toLowerCase() || x.label.toLowerCase() === String(account.segment).toLowerCase());
    if (s) return { key: s.key, label: s.label, source: 'crm' };
  }
  if (account.employees == null) return { key: 'midmarket', label: 'Mid-market', source: 'default', note: 'Employee count missing; defaulted to mid-market' };
  const s = SEGMENTS.find((x) => account.employees <= x.max);
  return { key: s.key, label: s.label, source: 'employees' };
}

// Template for one account: segment seats, then motion and AI-deal adjustments.
function templateFor(account, opts = {}) {
  const seg = segmentFor(account);
  const motion = motionKey(account.motion);
  let seats = TEMPLATES[seg.key].map((s) => Object.assign({}, s));
  const has = (role) => seats.some((s) => s.role === role && !s.second);
  const set = (role, required) => seats.forEach((s) => { if (s.role === role && !s.second) s.required = required; });

  if (motion === 'expand') {
    if (seg.key !== 'smb' && !seats.some((s) => s.second)) seats.push(R('champion', true, { second: true, note: 'in the new team or business unit' }));
    set('procurement', false);
    if (!has('implementer_admin')) seats.push(R('implementer_admin', false));
  }
  if (motion === 'rescue') {
    if (!has('executive_sponsor')) seats.push(R('executive_sponsor'));
    set('executive_sponsor', true);
    set('technical_evaluator', false);
    if (!has('implementer_admin')) seats.push(R('implementer_admin', true));
  }
  if (opts.aiDeal) {
    if (seg.key !== 'smb' && !has('security_risk')) seats.push(R('security_risk'));
    if ((seg.key === 'enterprise' || seg.key === 'strategic') && !has('legal')) seats.push(R('legal'));
  }
  return { segment: seg, motion, seats };
}

if (typeof module !== "undefined") module.exports = { ROLES, LEVELS, SEGMENTS, TEMPLATES, ORDER, motionKey, segmentFor, templateFor };
