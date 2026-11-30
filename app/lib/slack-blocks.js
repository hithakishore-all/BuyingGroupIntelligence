'use strict';
// Slack Block Kit layouts. Pure functions, so tests can check them without Slack.

const GATE = { accepted: ':white_check_mark: Accepted', not_now: ':double_vertical_bar: Not now', awaiting: ':hourglass_flowing_sand: Awaiting you', not_picked: '' };
const STATE = { keep_warm: 'Keep warm', reach_out: 'Reach out', confirm: 'Confirm first', connector: 'Connector', chosen: 'Chosen by you' };
const VERDICT = { ready: ':large_green_circle:', partial: ':large_yellow_circle:', not_ready: ':red_circle:' };

const HELP = [
  '*Buying Group Intelligence*: who to contact at your accepted accounts.',
  '`/bgi`: today\'s picks and accepted accounts',
  '`/bgi keystone`: one account: readiness, gaps and up to four people to reach',
  '`/bgi help`: this message',
  'Buttons: *Accept account*, *Select*, *Not now* (asks for a reason), *Send selected to Orbit*.'
].join('\n');

function cockpitBlocks(c, consoleUrl) {
  const rows = c.accounts.filter((a) => a.gate !== 'not_picked');
  const blocks = [
    { type: 'header', text: { type: 'plain_text', text: 'Buying groups · ' + c.as_of } },
    { type: 'context', elements: [{ type: 'mrkdwn', text: 'Which accounts → Why now → *Who to contact* → What to do next → Execute through GTM Orbit · fictional demo data' }] }];
  rows.forEach((a) => {
    blocks.push({ type: 'divider' });
    blocks.push({ type: 'section', text: { type: 'mrkdwn',
      text: `*${a.name}*${a.rank ? ' · #' + a.rank : ''} · ${a.segment} · ${a.motion}${a.action ? ' · ' + a.action : ''}\n${GATE[a.gate]}${a.gate === 'accepted' ? ` · readiness *${a.readiness}* · ${a.gaps} gaps` : ''}` },
      accessory: a.gate === 'accepted'
        ? { type: 'button', text: { type: 'plain_text', text: 'Open' }, action_id: 'bgi_open', value: a.key }
        : { type: 'button', text: { type: 'plain_text', text: 'Accept account' }, style: 'primary', action_id: 'bgi_accept', value: a.key } });
  });
  blocks.push({ type: 'context', elements: [{ type: 'mrkdwn', text: 'Try `/bgi keystone`.' + (consoleUrl ? ` <${consoleUrl}|Open the cockpit>` : '') }] });
  return blocks;
}

function accountBlocks(a) {
  const w = a.where || {};
  const blocks = [
    { type: 'header', text: { type: 'plain_text', text: a.account.name } },
    { type: 'context', elements: [{ type: 'mrkdwn', text: `${a.segment.label} · ${a.account.motion}${w.rank ? ' · Account Focus #' + w.rank : ''} · \`${a.key}\`` }] }];
  if (w.why) blocks.push({ type: 'section', text: { type: 'mrkdwn', text: `*Why now*\n${w.why}` } });
  if (a.locked) {
    blocks.push({ type: 'section', text: { type: 'mrkdwn', text: '_Accept the account to see its buying group and recommended contacts._' },
      accessory: { type: 'button', text: { type: 'plain_text', text: 'Accept account' }, style: 'primary', action_id: 'bgi_accept', value: a.key } });
    return blocks;
  }
  const r = a.whether;
  blocks.push({ type: 'section', text: { type: 'mrkdwn',
    text: `*Whether you can execute* ${VERDICT[r.verdict.level]} readiness *${r.template}* (was ${r.legacy_four_roles} on four fixed roles)\n${r.verdict.text}. ${r.seats_engaged} of ${r.seats_required} required seats engaged.` } });
  if (a.what.length) blocks.push({ type: 'section', text: { type: 'mrkdwn', text: '*What is missing*\n' + a.what.map((g) => `• *${g.label}${g.second ? ' (2nd)' : ''}*: look for ${g.look_for}. _${g.path}_`
    + (g.suggestion ? `\n    Suggested by ${g.suggestion.provider_label} (sample): ${g.suggestion.name}, ${g.suggestion.title}${g.suggestion.verified ? '' : ', catch-all email'}. Add it in the cockpit.` : '')).join('\n') } });
  blocks.push({ type: 'section', text: { type: 'mrkdwn', text: `*Who to reach* (up to ${a.who.length})` } });
  a.who.forEach((p) => {
    const d = p.decision;
    blocks.push({ type: 'section', text: { type: 'mrkdwn',
      text: `*${p.rank}. ${p.name}*, ${p.title || 'no title'} · ${p.role_label} · score ${p.score}\n${STATE[p.state] || p.state}${p.path ? ' · next: ' + p.path : ''}\n_${p.why}_${d ? `\n${d.decision === 'selected' ? ':white_check_mark: Selected' : ':x: Not now: ' + d.reason}` : ''}` } });
    if (!d) blocks.push({ type: 'actions', elements: [
      { type: 'button', text: { type: 'plain_text', text: 'Select' }, style: 'primary', action_id: 'bgi_select', value: a.key + '|' + p.person },
      { type: 'button', text: { type: 'plain_text', text: 'Not now' }, action_id: 'bgi_reject', value: a.key + '|' + p.person }] });
  });
  blocks.push({ type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: `Send ${a.selected.length || ''} selected to Orbit`.replace('  ', ' ') }, action_id: 'bgi_orbit', value: a.key, style: a.selected.length ? 'primary' : undefined }].map((b) => { if (!b.style) delete b.style; return b; }) });
  return blocks;
}

function rejectModal(key, person, name, reasons) {
  return { type: 'modal', callback_id: 'bgi_reject_submit', private_metadata: key + '|' + person,
    title: { type: 'plain_text', text: 'Not now' }, submit: { type: 'plain_text', text: 'Save' },
    blocks: [{ type: 'input', block_id: 'reason', label: { type: 'plain_text', text: 'Why not ' + name + '?' },
      element: { type: 'static_select', action_id: 'value', options: reasons.map((r) => ({ text: { type: 'plain_text', text: r }, value: r })) } }] };
}

module.exports = { cockpitBlocks, accountBlocks, rejectModal, HELP };
