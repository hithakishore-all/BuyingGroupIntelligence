# Changelog

## 0.4.1 · 2026-12-01 · Apollo and cost-aware provider order

- Apollo joins the sample provider waterfall. Provider order now follows the deal as well as the region: SMB and mid-market deals in North America start with Apollo (the lowest-cost provider) and escalate only on a miss; enterprise deals keep ZoomInfo and Demandbase first, with Apollo as the fallback.
- Relative sample credits per provider; each account shows credits spent and credits per filled seat, and each waterfall step shows its cost.
- New demo cases: Bayview Property Management (Apollo first, escalates to ZoomInfo) and Northstar's end-user lead (Apollo fills what the premium providers missed). 29 tests.

## 0.4.0 · 2026-11-30 · Contact sourcing and data quality

- Quality gates on every contact before scoring: opt-out, bounce, failed verification, left the company, shared inbox, duplicates, incomplete; warnings for stale (over 180 days) and aging (over 90 days) records and catch-all emails.
- A data quality panel per account: share of fresh records, counts of aging, stale, blocked and risky records, and each check with its action.
- A provider waterfall for empty required seats only, by region: ZoomInfo then Demandbase (North America), Lusha then Cognism (EMEA), ZoomInfo then Lusha (APAC). Stops at the first verified match; a catch-all keeps it going; the CRM opt-out wins; every attempt and credit is recorded. Provider results are fictional sample data.
- Suggestions appear on gap cards with **Add to buying group**; they never change readiness, and the hand-off says where an added person came from and which channels are allowed.
- Channel rules by country: cold email withheld in Germany, Austria and Canada without consent.
- The product chain is shown in the cockpit: GTM Orbit → Account Focus → Buying Group Intelligence → GTM Orbit.
- Postgres: `bgi.provider_record`, views `v_data_quality` and `v_sourcing_attempt`; contacts carry `country`, `last_verified`, `email_status`.
- New `docs/SOURCING.md`; 28 tests.

## 0.3.0 · 2026-11-28 · Postgres

- Live mode moves from Snowflake to Postgres (any Postgres 14+: Neon, Supabase, Postgres.app, Docker).
- `npm run db:setup` creates schema `bgi`, views and seed data, and builds the first run; `npm run engine` rebuilds.
- Least-privilege login `bgi_app` (`postgres/04_app_role.sql`); you set its password with `\password`.
- The Postgres run is identical to the offline run (inputs keep their source order); a live test covers setup, views, permissions and the whole decision chain.
- Removed: Snowflake SQL, the generated stored procedure, `snowflake-sdk` and Cortex mode.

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
