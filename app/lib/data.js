'use strict';
const fs = require('fs');
const path = require('path');
const SEED = path.join(__dirname, '..', '..', 'data', 'seed');
function load(dir = SEED) {
  const j = (f, dflt) => { const p = path.join(dir, f); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : dflt; };
  return {
    accounts: j('accounts.json'), contacts: j('contacts.json'), signals: j('signals.json'), config: j('config.json'),
    accountFocus: j('account_focus.json', null),   // WHERE: imported from Account Focus
    decisions: j('decisions.json', []),            // seller acceptance, starting state for the demo
    drafts: j('drafts.json', []),                  // scripted wording; every claim is validated
    providers: j('providers.json', []),            // sample enrichment results, used only for empty seats
  };
}
module.exports = { load, SEED };
