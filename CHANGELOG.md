# Changelog

## 0.2.0 · 2026-11-28 · Buying Group Intelligence

- Renamed from Contact Focus. Positioned for enterprise GTM: buying-group coverage, persona fit and stakeholder gaps.
- The cockpit follows the decision chain: Which accounts → Why now → Who to contact → What to do next → Execute through GTM Orbit. "Who to contact" keeps the storyline: Contact readiness (whether) → Buying-group gaps (what) → Recommended contacts (who).
- Which accounts and why now imported from Account Focus (`data/base/account_focus.json`, or `09_link_account_focus.sql` live).
- Seller acceptance gate: the buying group opens only for accepted accounts.
- Eligibility: duplicate emails merged; shared inboxes, bounced and departed contacts suppressed.
- Up to four recommended contacts per account, with connectors when fewer seats are filled.
- Every reason cites evidence IDs; a validator removes uncited claims (one demo claim is removed on purpose).
- Rescue rule: a champion silent past 30 days is flagged to re-engage.
- Seller actions: select, swap, not now with a reason; hand-off to GTM Orbit's `POST /api/runs`.
- Production stack: Express cockpit and API, Slack bot (Socket Mode), Snowflake procedure generated from the engine, Salesforce Apex seed, Python data generator, 24 tests.

## 0.1.0 · 2026-11-28 · Contact Focus

- Role library, segment templates, motion adjustments, scoring and slate over the Account Focus book.
