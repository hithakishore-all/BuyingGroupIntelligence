'use strict';
// Title -> function, seniority and buying role, with a confidence.
// Rules run in order; the first match wins. Messy titles that match nothing fall back to
// a seniority-only guess at low confidence (a model call could replace this step later, still with a confidence).

const SENIORITY = [
  [/\b(chief|ceo|cfo|coo|cio|cto|ciso|cro|cmo|president|owner|founder)\b/i, 'C'],
  [/\b(svp|evp|vp|vice president)\b/i, 'VP'],
  [/\b(director|head of)\b/i, 'DIR'],
  [/\b(manager|lead|supervisor|controller)\b/i, 'MGR'],
];

const FUNCTION = [
  [/\b(cfo|finance|financial|controller|treasur|fp&a)\b/i, 'Finance'],
  [/\b(procurement|purchasing|sourcing|vendor management)\b/i, 'Procurement'],
  [/\b(ciso|security|risk|compliance|grc|privacy)\b/i, 'Security'],
  [/\b(counsel|legal|attorney)\b/i, 'Legal'],
  [/\b(cio|cto|it|information|technology|engineering|architect|systems|network|data)\b/i, 'IT'],
  [/\b(coo|operations|service|field|clinical|scheduling|dispatch|distribution|homecare|lab|logistics)\b/i, 'Operations'],
  [/\b(ceo|president|owner|founder)\b/i, 'Executive'],
];

// [pattern, role, confidence]
const ROLE_RULES = [
  [/\b(cfo|chief financial|vp,? finance|finance director|controller)\b/i, 'economic_buyer', 0.85],
  [/\b(procurement|purchasing|sourcing)\b/i, 'procurement', 0.9],
  [/\b(ciso|chief information security|security|grc|risk)\b/i, 'security_risk', 0.85],
  [/\b(counsel|legal)\b/i, 'legal', 0.9],
  [/\b(ceo|coo|cio|cro|chief|president|svp|evp)\b/i, 'executive_sponsor', 0.8],
  [/\b(vp|vice president)\b/i, 'executive_sponsor', 0.65],
  [/\b(it director|architect|head of engineering|it manager|it lead|cto)\b/i, 'technical_evaluator', 0.8],
  [/\b(systems analyst|business systems analyst|admin|administrator|revops|it operations)\b/i, 'implementer_admin', 0.75],
  [/\b(director|head of)\b/i, 'champion', 0.7],
  [/\b(manager|lead|supervisor)\b/i, 'end_user_lead', 0.65],
];

function first(rules, title, dflt) {
  for (const [re, v] of rules) if (re.test(title)) return v;
  return dflt;
}

function classifyTitle(title) {
  const t = String(title || '').trim();
  if (!t) return { function: null, seniority: null, role: null, confidence: 0, basis: 'no title' };
  const seniority = first(SENIORITY, t, 'IC');
  const fn = first(FUNCTION, t, 'Other');
  for (const [re, role, conf] of ROLE_RULES) {
    if (re.test(t)) return { function: fn, seniority, role, confidence: conf, basis: 'title' };
  }
  return { function: fn, seniority, role: seniority === 'IC' ? 'implementer_admin' : 'end_user_lead', confidence: 0.4, basis: 'seniority only' };
}

// What a customer speaker said on a call nudges the role (behavior beats title when the title is vague).
const BEHAVIOR = {
  'Budget': 'economic_buyer',
  'Tracker: Budget': 'economic_buyer',
  'Process': 'procurement',
  'Pain': 'champion',
  'Priority alignment': 'champion',
  'Commitment': 'champion',
  'Interest': 'champion',
  'Expansion': 'champion',
};

if (typeof module !== "undefined") module.exports = { classifyTitle, BEHAVIOR };
