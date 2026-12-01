#!/usr/bin/env python3
"""Buying Group Intelligence: build every seed file from one place, so all systems agree.

Inputs  (data/base/)  the fictional book shared with Account Focus and GTM Orbit:
                      accounts, contacts, signals, config, and account_focus.json (today's picks and why-now,
                      exported from Account Focus by app/scripts/import-account-focus.js).
Outputs (generated):  data/seed/*.json        what the Node engine and tests read
                      salesforce/seed.apex    anonymous Apex that loads the same accounts and contacts
                      postgres/03_seed.sql    loads the same records into Postgres

Run from the repo root:  python3 data/generate_data.py
Re-running gives byte-identical files. All companies, people and numbers are fictional.
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.path.join(ROOT, 'data', 'base')
SEED = os.path.join(ROOT, 'data', 'seed')
MARK = 'Buying Group Intelligence demo'


def read(name):
    with open(os.path.join(BASE, name), encoding='utf-8') as f:
        return json.load(f)


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)


def dump(obj):
    return json.dumps(obj, indent=1, ensure_ascii=False) + '\n'


accounts = read('accounts.json')
contacts = read('contacts.json')
signals = read('signals.json')
config = read('config.json')
account_focus = read('account_focus.json')

# Settings this product adds to the shared config.
config = dict(config)
config.update({'product': 'Buying Group Intelligence', 'bgi_version': 'bgi_v0.3', 'max_recommended': 4})

# Contact sourcing and data quality (docs/SOURCING.md). Provider names describe common market options;
# every provider record below is fictional sample data, not output from any real service.
config['sourcing'] = {
    'orchestrator': 'Clay (sample)',
    # Provider order by region. Enterprise and strategic deals: deepest coverage first, Apollo as the low-cost fallback.
    'routes': {'NA': ['zoominfo', 'demandbase', 'apollo'], 'EMEA': ['lusha', 'cognism'], 'APAC': ['zoominfo', 'lusha']},
    # Smaller deals start with the lowest-cost provider and escalate only when it misses.
    'segment_routes': {'smb': {'NA': ['apollo', 'zoominfo']}, 'midmarket': {'NA': ['apollo', 'zoominfo', 'demandbase']}},
    # Credits are relative sample costs per returned record, not real prices.
    'providers': {
        'zoominfo': {'label': 'ZoomInfo', 'credits': 3},
        'demandbase': {'label': 'Demandbase', 'credits': 3},
        'apollo': {'label': 'Apollo', 'credits': 1},
        'lusha': {'label': 'Lusha', 'credits': 2},
        'cognism': {'label': 'Cognism', 'credits': 3},
    },
    'fresh_days': 90,
    'stale_days': 180,
    # Countries where cold B2B email generally needs prior consent: email is withheld unless consent is on file.
    'consent_email_countries': ['DE', 'AT', 'CA'],
}

# Country per account (shared base data carries only the region). Everything else defaults by region.
COUNTRY_BY_ACCOUNT = {'GTM-0002': 'GB', 'GTM-0022': 'GB', 'GTM-0005': 'NL', 'GTM-0010': 'DE', 'GTM-0017': 'CA'}
REGION_COUNTRY = {'NA': 'US', 'EMEA': 'GB', 'APAC': 'AU'}
accounts = [dict(a, country=COUNTRY_BY_ACCOUNT.get(a['key'], REGION_COUNTRY.get(a.get('region'), 'US'))) for a in accounts]
country_of = {a['key']: a['country'] for a in accounts}

# Records that prove the eligibility rules (each one is named in the README's demo table).
ELIGIBILITY_DEMO = [
    {'id': '003ORB000000089AAA', 'account': 'GTM-0024', 'name': 'L. Ortega', 'title': 'VP, Service Ops', 'role': None,
     'email': 'luis.ortega@keystoneelevator.example', 'last_engaged': None, 'opted_out': False, 'do_not_call': False,
     '_demo': 'duplicate email of Luis Ortega: merged'},
    {'id': '003ORB000000090AAA', 'account': 'GTM-0024', 'name': 'Service Desk', 'title': 'Service Desk', 'role': None,
     'email': 'service@keystoneelevator.example', 'last_engaged': None, 'opted_out': False, 'do_not_call': False,
     '_demo': 'shared inbox: suppressed'},
    {'id': '003ORB000000117AAA', 'account': 'GTM-0011', 'name': 'Mark Dunn', 'title': 'IT Manager', 'role': None,
     'email': 'mark.dunn@pacificcresthome.example', 'last_engaged': None, 'opted_out': False, 'do_not_call': False,
     'email_bounced': True, '_demo': 'bounced email: suppressed'},
    {'id': '003ORB000000091AAA', 'account': 'GTM-0024', 'name': 'Marco Bellini', 'title': 'Director of Field Dispatch', 'role': None,
     'email': 'marco.bellini@keystoneelevator.example', 'last_engaged': None, 'opted_out': False, 'do_not_call': False,
     '_demo': 'eligible but not recommended: the person a seller can swap in'},
]
known = {c['id'] for c in contacts}
contacts = contacts + [c for c in ELIGIBILITY_DEMO if c['id'] not in known]

# CRM data quality fields. Default: verified when last engaged, else on the last CRM hygiene pass.
HYGIENE_PASS = '2026-08-24'
QUALITY = {
    '003ORB000000088AAA': {'last_verified': '2026-03-30', '_demo': 'stale: re-verify before sending'},   # Renee Albright
    '003ORB000000002AAA': {'last_verified': '2026-06-15', '_demo': 'aging: re-verify in the next batch'},  # Jordan Patel
    '003ORB000000091AAA': {'email_status': 'catch_all', '_demo': 'catch-all domain: one-to-one only'},   # Marco Bellini
}


def with_quality(c):
    c = dict(c)
    q = QUALITY.get(c['id'], {})
    c['country'] = country_of.get(c['account'], 'US')
    c['last_verified'] = q.get('last_verified') or c.get('last_engaged') or HYGIENE_PASS
    c['email_status'] = q.get('email_status') or ('invalid' if c.get('email_bounced') else 'valid' if c.get('email') else None)
    if q.get('_demo') and not c.get('_demo'):
        c['_demo'] = q['_demo']
    return c


contacts = [with_quality(c) for c in contacts]


# Sample provider records: what an enrichment waterfall would return for empty seats. Fictional people.
def prv(provider, account, name, title, status='valid', as_of='2026-11-08', email=None, demo=None):
    first, last = name.lower().replace('.', '').split(' ', 1)
    domain = {'GTM-0024': 'keystoneelevator', 'GTM-0001': 'northstarfield', 'GTM-0002': 'juniperridgehealth',
              'GTM-0010': 'kestrelbio', 'GTM-0005': 'verdantgrid', 'GTM-0006': 'tessellateretail',
              'GTM-0018': 'bayviewpm', 'GTM-0020': 'cascadewater'}[account]
    r = {'provider': provider, 'account': account, 'name': name, 'title': title,
         'email': email or '%s.%s@%s.example' % (first, last.replace(' ', ''), domain),
         'email_status': status, 'country': country_of[account], 'as_of': as_of}
    if demo:
        r['_demo'] = demo
    return r


providers = [
    prv('zoominfo', 'GTM-0024', 'Tasha Greene', 'Field Service Manager', demo='first provider matches: waterfall stops'),
    prv('zoominfo', 'GTM-0024', 'Owen Pratt', 'Procurement Manager', 'catch_all', demo='catch-all: kept looking'),
    prv('demandbase', 'GTM-0024', 'Priya Raman', 'Director of Procurement', demo='second provider verifies the seat'),
    prv('zoominfo', 'GTM-0001', 'Morgan Ellis', 'Director of Field Service', email='morgan.ellis@northstarfield.example',
        demo='opted out in CRM: the opt-out wins over provider data'),
    prv('demandbase', 'GTM-0001', 'Avery Brooks', 'Head of Field Operations'),
    prv('zoominfo', 'GTM-0001', 'Grace Liu', 'CFO'),
    prv('demandbase', 'GTM-0001', 'Ben Carter', 'IT Director'),
    prv('lusha', 'GTM-0002', 'Fiona Marsh', 'Head of Clinical Operations', demo='EMEA routes to Lusha first'),
    prv('cognism', 'GTM-0002', 'Gareth Hughes', 'Finance Director', demo='Cognism fills what Lusha missed'),
    prv('cognism', 'GTM-0002', 'Aisha Rahman', 'IT Director', 'catch_all', demo='only a risky match: one-to-one only'),
    prv('lusha', 'GTM-0010', 'Katrin Vogel', 'CFO', demo='Germany: call or warm intro only'),
    prv('lusha', 'GTM-0005', 'Sanne de Vries', 'IT Director'),
    prv('lusha', 'GTM-0006', 'Mia Thompson', 'CFO', demo='APAC: ZoomInfo missed, Lusha matched'),
    prv('apollo', 'GTM-0001', 'Marcus Webb', 'Dispatch Manager', demo='enterprise: Apollo is the last fallback and fills the seat'),
    prv('apollo', 'GTM-0018', 'Elena Ruiz', 'Operations Director', demo='mid-market: Apollo first, verified for 1 credit'),
    prv('zoominfo', 'GTM-0018', 'Tom Hadley', 'Director of Operations', demo='Apollo had no second champion: escalate to ZoomInfo'),
    prv('apollo', 'GTM-0020', 'Rob Kim', 'IT Manager', demo='mid-market: Apollo first'),
]

# Scripted agent wording. Every claim is validated; the second has no evidence ID and is removed on purpose.
drafts = [
    {'account': 'GTM-0024', 'person': '003ORB000000081AAA',
     'text': 'Named CFO in September, a week before the CEO announced the 12% service-cost program',
     'refs': ['PUB-NEWS-0024-01', 'PUB-ER-0024-Q3']},
    {'account': 'GTM-0024', 'person': '003ORB000000088AAA',
     'text': 'Renee is leading the vendor consolidation and wants a decision this quarter', 'refs': []},
    {'account': 'GTM-0012', 'person': '003ORB000000121AAA',
     'text': 'Agreed to a follow-up review on the last call, then went quiet', 'refs': ['GONG-8790#9']},
]

# Starting state for the demo: the seller has already accepted two of today's picks.
decisions = [
    {'account': 'GTM-0024', 'person': None, 'decision': 'accepted', 'reason': None, 'actor': config['owner']['name'],
     'via': 'seed', 'at': '2026-11-09T07:42:00Z'},
    {'account': 'GTM-0001', 'person': None, 'decision': 'accepted', 'reason': None, 'actor': config['owner']['name'],
     'via': 'seed', 'at': '2026-11-09T07:44:00Z'},
]

# ---- data/seed ----
for name, obj in [('accounts.json', accounts), ('contacts.json', contacts), ('signals.json', signals),
                  ('config.json', config), ('account_focus.json', account_focus), ('drafts.json', drafts),
                  ('decisions.json', decisions), ('providers.json', providers)]:
    write(os.path.join(SEED, name), dump(obj))


# ---- salesforce/seed.apex ----
def apex_str(s):
    return "'" + str(s).replace('\\', '\\\\').replace("'", "\\'") + "'"


TYPE = {'Customer': 'Customer - Direct', 'Prospect': 'Prospect'}
lines = [
    '// Buying Group Intelligence demo seed. Generated by data/generate_data.py. All data is fictional.',
    "// Safe to re-run: it deletes only records it created (Account.Site = '%s')." % MARK,
    '// Run: sf apex run --file salesforce/seed.apex --target-org <alias>',
    'String MARK = %s;' % apex_str(MARK),
    'List<Account> old = [SELECT Id FROM Account WHERE Site = :MARK];',
    'delete [SELECT Id FROM Contact WHERE AccountId IN :old];',
    'delete old;',
    'Map<String, Account> acc = new Map<String, Account>();',
]
for a in accounts:
    emp = 'null' if a.get('employees') is None else str(a['employees'])
    lines.append("acc.put(%s, new Account(Name=%s, AccountNumber=%s, Site=MARK, Industry=%s, NumberOfEmployees=%s, Type=%s, BillingCountryCode=%s));" % (
        apex_str(a['key']), apex_str(a['name']), apex_str(a['key']), apex_str(a.get('industry') or 'Other'), emp,
        apex_str(TYPE.get(a['type'], 'Prospect')), apex_str(a['country'])))
lines.append('insert acc.values();')
lines.append('List<Contact> cons = new List<Contact>();')
for c in contacts:
    parts = c['name'].split(' ', 1)
    first, last = (parts[0], parts[1]) if len(parts) == 2 else ('', parts[0])
    desc = 'bgi_key=%s; bgi_role=%s; last_engaged=%s; last_verified=%s; email_status=%s' % (
        c['id'], c.get('role') or '', c.get('last_engaged') or '', c.get('last_verified') or '', c.get('email_status') or '')
    fields = ['AccountId=acc.get(%s).Id' % apex_str(c['account']), 'FirstName=%s' % apex_str(first), 'LastName=%s' % apex_str(last),
              'Title=%s' % apex_str(c.get('title') or ''), 'HasOptedOutOfEmail=%s' % ('true' if c.get('opted_out') else 'false'),
              'DoNotCall=%s' % ('true' if c.get('do_not_call') else 'false'), 'Description=%s' % apex_str(desc)]
    if c.get('email'):
        fields.append('Email=%s' % apex_str(c['email']))
    if c.get('email_bounced'):
        fields.append("EmailBouncedReason='Mailbox does not exist (demo)'")
        fields.append('EmailBouncedDate=DateTime.newInstance(2026, 11, 2)')
    lines.append('cons.add(new Contact(%s));' % ', '.join(fields))
lines.append('insert cons;')
lines.append("System.debug('Buying Group Intelligence demo: ' + acc.size() + ' accounts, ' + cons.size() + ' contacts.');")
write(os.path.join(ROOT, 'salesforce', 'seed.apex'), '\n'.join(lines) + '\n')


# ---- postgres/03_seed.sql ----
def pg_json(obj):
    body = json.dumps(obj, ensure_ascii=False, separators=(',', ':'))
    if '$seed$' in body:
        raise SystemExit('seed data must not contain $seed$')
    return '$seed$' + body + '$seed$::jsonb'


def pg_load(table, key_expr, acct_expr, rows):
    return ('TRUNCATE bgi.%s;\nINSERT INTO bgi.%s (k, account_key, ord, data)\nSELECT %s, %s, x.n, x.value FROM jsonb_array_elements(%s) WITH ORDINALITY AS x(value, n);\n'
            % (table, table, key_expr, acct_expr, pg_json(rows)))


sql = [
    '-- Buying Group Intelligence · 03 seed. Generated by data/generate_data.py. Fictional data only.',
    '-- Safe to re-run: each input table is emptied first; app decisions other than the seed ones are kept.',
    'BEGIN;',
    pg_load('account', "x.value->>'key'", "x.value->>'key'", accounts),
    pg_load('contact', "x.value->>'id'", "x.value->>'account'", contacts),
    pg_load('signal', "x.value->>'ref'", "x.value->>'account'", signals),
    pg_load('provider_record', "(x.value->>'provider') || '|' || (x.value->>'account') || '|' || x.n", "x.value->>'account'", providers),
    pg_load('draft', "(x.value->>'account') || '|' || (x.value->>'person') || '|' || x.n", "x.value->>'account'", drafts),
    'TRUNCATE bgi.account_focus;',
    "INSERT INTO bgi.account_focus (data, source) VALUES (%s, 'seed export');" % pg_json(account_focus),
    '',
    'TRUNCATE bgi.config;',
    'INSERT INTO bgi.config (k, v) SELECT key, value FROM jsonb_each(%s);' % pg_json(config),
    '',
    '-- Demo starting state: two accepted accounts. Later decisions are appended by the app.',
    "DELETE FROM bgi.decision WHERE via = 'seed';",
    'INSERT INTO bgi.decision (account_key, person_id, decision, reason, actor, via, at)',
    "SELECT d->>'account', d->>'person', d->>'decision', d->>'reason', d->>'actor', d->>'via', (d->>'at')::timestamptz FROM jsonb_array_elements(%s) d;"
    % pg_json(decisions),
    'COMMIT;',
    '',
]
write(os.path.join(ROOT, 'postgres', '03_seed.sql'), '\n'.join(sql))

print('Wrote data/seed (%d accounts, %d contacts, %d signals, %d sample provider records), salesforce/seed.apex, postgres/03_seed.sql'
      % (len(accounts), len(contacts), len(signals), len(providers)))
