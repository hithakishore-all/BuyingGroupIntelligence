# Buying Group Intelligence

> **© 2026 Hitha Kishore. All rights reserved.** Shared for portfolio viewing only. No copying, reuse or derivative work without written permission. See [LICENSE](LICENSE).

**Best for enterprise GTM. Goes beyond contact discovery to buying-group coverage, persona fit and stakeholder gaps.** Part of [GTM Orbit](https://github.com/hithakishore-all/gtm-orbit), right after [Account Focus](https://github.com/hithakishore-all/account_focus).

Account Focus tells a seller *which accounts* deserve attention today and *why now*. Buying Group Intelligence takes the accounts the seller accepts and answers the next questions: **whether** they can execute, **what** is missing from the buying group, and **who** to reach first, with every reason tied to evidence. Selected people go to GTM Orbit, which drafts outreach for the seller to approve. Together they form one decision chain:

**Which accounts → Why now → Who to contact → What to do next → Execute through GTM Orbit**

**[Watch the 3-minute walkthrough](https://hithakishore-all.github.io/buying-group-intelligence/)** (no sound, captioned, with chapters) · **[Try the live demo](https://hithakishore-all.github.io/buying-group-intelligence/#GTM-0024)**

![The cockpit: the next step, the decision chain and Keystone Elevator's account priority](docs/screenshots/cockpit.png)

![Who to contact: readiness, the role-coloured seat map and the empty seats](docs/screenshots/who-to-contact.png)

> All companies, people and numbers in this repo are fictional. Emails use the `.example` domain. The accounts are the same fictional book Account Focus and GTM Orbit use.

## Contents

- [Why this exists](#why-this-exists)
- [Where contacts come from](#where-contacts-come-from)
- [Contact sourcing and data quality](#contact-sourcing-and-data-quality)
- [Try it in 2 minutes, no accounts needed](#try-it-in-2-minutes-no-accounts-needed)
- [Ways to run it](#ways-to-run-it)
- [Using the web cockpit](#using-the-web-cockpit)
- [Using the Slack bot](#using-the-slack-bot)
- [The demo records](#the-demo-records)
- [How it works](#how-it-works)
- [Beyond the prototype](#beyond-the-prototype)
- [Full setup](#full-setup)
- [Configuration](#configuration)
- [HTTP API](#http-api)
- [Testing](#testing)
- [Project layout](#project-layout)
- [Security and data handling](#security-and-data-handling)
- [Troubleshooting](#troubleshooting)
- [FAQ and known limitations](#faq-and-known-limitations)
- [License](#license)

## Why this exists

Deals are won by groups of people, but sellers work one or two contacts, and their tools hand them lists, not coverage.

| Evidence | Number | Source |
| --- | --- | --- |
| People who influence a B2B purchase | 13 internal stakeholders and 9 external participants, on average | [Forrester, State of Business Buying 2026](https://www.forrester.com/blogs/state-of-business-buying-2026) |
| Buying group size when the purchase has genAI features | Doubles: 14 members vs 7 | Same |
| Procurement as a decision maker | 53% of buying cycles | Same |
| Buyer contacts in won vs lost deals | Won deals have twice as many | [Gong Labs, 1.8M deals closed in 2024](https://www.gong.io/resources/labs/data-shows-top-reps-dont-just-sell-they-orchestrate-with-ai/) |
| Win-rate lift from multi-threading, deals over $50K | 130% on average | Same |
| Decision-maker titles sellers target, by segment | SMB 4.6 · mid-market 5.6 · enterprise 6.0 | [Belkins 2026 study of 1,871 ICPs](https://belkins.io/blog/b2b-buying-committee-study) (self-reported) |

Everyone sells contacts. Buying Group Intelligence sells **coverage**: which seats this deal needs, which are empty, and who to reach first.

| Principle | What it means in the product |
| --- | --- |
| Roles before people | Seats come from the account's segment and motion: SMB 5, mid-market 6, enterprise 7, strategic 9 |
| The gate | No buying group until the seller accepts the account from Account Focus |
| Permission before scoring | Opted-out, bounced, unverifiable, departed, shared-inbox and incomplete records are shown with the reason and never recommended |
| CRM first, providers for gaps | Outside providers are asked only for required seats that are still empty, in a set order by region, stopping at the first verified match |
| Cited or removed | Every reason carries evidence IDs; the validator removes the rest |
| Four, not forty | Up to four people to act on now; the full template stays visible as coverage |
| Numbers are deterministic | A model may add wording, never set a score |
| The seller decides | Nothing is sent to a buyer from here; GTM Orbit drafts and the seller approves |

## Where contacts come from

This is a prototype: every company, person and record is fictional sample data, and vendor names describe common market options, not partnerships. It is built to work with the systems a revenue team already runs. Your own CRM and conversations come first; outside contact data only fills seats that are still empty. The cockpit shows the same table under **Data sources**, and each person card shows where that person was found and when their email was last verified.

| Source | What it adds | In this prototype | For example |
| --- | --- | --- | --- |
| CRM contacts | Names, titles, roles the rep assigned, opt-outs, bounces, country, last verified date, email status | Live, sample data | Salesforce, HubSpot, Microsoft Dynamics |
| Call and meeting recordings | Who joined, who spoke, and what they asked about | Live, sample data | Gong, Chorus, Zoom |
| Public news | New executives and leadership changes, before they reach the CRM | Live, sample data | Press releases, earnings calls, leadership pages |
| Account priority and why now | Which accounts to work today, with the cited reason | Live, from Account Focus | Account Focus in GTM Orbit |
| Calendar and email | Who meets, replies and gets copied in | Planned | Google Workspace, Microsoft 365 |
| Contact data providers, North America, enterprise | New people for empty seats; deepest coverage first | Live, sample data, empty seats only | ZoomInfo, then Demandbase, then Apollo |
| Contact data providers, North America, SMB and mid-market | The lowest-cost provider first; escalate only on a miss | Live, sample data, empty seats only | Apollo, then ZoomInfo, then Demandbase |
| Contact data providers, EMEA | The same, from providers built for European data rules | Live, sample data, empty seats only | Lusha, then Cognism |
| Waterfall orchestration | Runs the provider order, keys and credits | Simulated | Clay, or a small internal service |
| Job changes and intent | Former champions who moved to an account, and people researching the category | Planned | UserGems, Common Room, 6sense, Apollo job-change tracking |
| Product usage | Admins and power users at existing customers | Planned | Your product analytics |

![Data sources in the cockpit](docs/screenshots/data-sources.png)

The rules are the same whichever sources are connected: opted-out, bounced, departed and shared-inbox records are never recommended; duplicates are merged; every reason cites the record, call or news item behind it; and nothing personal is inferred.

## Contact sourcing and data quality

Buying Group Intelligence sits between Account Focus and execution in GTM Orbit, so it is where contact data either earns trust or loses it. Full design, rules and sources: [docs/SOURCING.md](docs/SOURCING.md).

- **Quality gates on every record.** Before scoring, each contact is checked for opt-out, bounce, failed verification, job change, shared inbox, duplicates and freshness. Blocking problems keep a person off the list; warnings (verified more than 180 days ago, catch-all email) keep them on it with a required step such as *Re-verify before sending*.
- **A data quality panel per account.** The share of usable contacts verified in the last 90 days, counts of aging, stale, blocked and risky records, and each check with its action.
- **A provider waterfall for empty seats only, ordered by deal and region.** Enterprise deals in North America try ZoomInfo, then Demandbase, then Apollo as the low-cost fallback; SMB and mid-market deals start with Apollo and escalate only on a miss; EMEA tries Lusha, then Cognism; APAC tries ZoomInfo, then Lusha. Each account shows credits spent and credits per filled seat. The first verified match stops the search, a catch-all keeps it going, no match costs nothing, and every attempt and credit is recorded. If a provider returns someone who opted out in the CRM, the CRM wins.
- **Apollo where it's strongest.** Apollo goes first for SMB and mid-market seats in North America and last for enterprise seats; it isn't in the EMEA route. An Apollo email counts only once it passes verification. Full reasoning: [Where Apollo fits](docs/SOURCING.md#where-apollo-fits).
- **Suggestions, not changes.** A provider-found person appears on the gap card with **Add to buying group**. It never changes readiness and nobody is contacted until the seller adds them; the hand-off to Orbit says where they came from.
- **Channel rules by country.** In Germany, Austria and Canada, cold email is withheld unless consent is on file, so the next step becomes a call or a warm intro.

![Data quality: freshness, blocks and warnings for one account](docs/screenshots/data-quality.png)

![The provider waterfall on Keystone's empty seats](docs/screenshots/provider-waterfall.png)

![A mid-market deal: Apollo first, ZoomInfo only on a miss](docs/screenshots/apollo-first.png)

## Try it in 2 minutes, no accounts needed

You need [Node.js 20 or newer](https://nodejs.org/) and git.

```bash
git clone https://github.com/hithakishore-all/BuyingGroupIntelligence.git
cd BuyingGroupIntelligence/app
npm ci
npm run offline
```

Open **http://127.0.0.1:3300**. Keystone Elevator opens first, already accepted.

No git? Download the ZIP from the green **Code** button on GitHub, unzip it (the folder is `BuyingGroupIntelligence-main`), and run the last two commands in its `app` folder. No Node at all? Open [`demo/index.html`](demo/index.html) in a browser: the same cockpit with the data built in, no server needed.

## Ways to run it

| Mode | Command | Needs | Decisions are kept |
| --- | --- | --- | --- |
| Offline | `npm run offline` | Node only | In memory until restart (**Reset demo** clears them) |
| Offline + Slack | `npm run offline` with Slack tokens in `app/.env` | A Slack workspace | In memory |
| Live | `npm start` with `DATABASE_URL` in `app/.env` | Postgres, e.g. a free Neon or Supabase database (Salesforce optional) | In Postgres (`bgi.decision`) |
| Demo page | open `demo/index.html` | A browser | In that browser |
| Terminal | `npm run slate -- keystone` | Node only | Read-only |

To hand off to GTM Orbit for real, run Orbit too (it listens on 3030); otherwise the hand-off is saved and the cockpit says Orbit isn't running.

## Using the web cockpit

The page follows the decision chain from top to bottom.

1. **Which accounts.** The left list shows Account Focus's picks for today first, then the rest of the book. Each pick shows *Awaiting you*, *Accepted* or *Not now*. Step 1 shows Account Focus's priority, attractiveness, momentum and confidence, with **Accept account** and **Not now**.
2. **Why now.** Account Focus's cited reason, its suggested action and the evidence IDs.
3. **Who to contact.** Opens only after you accept the account.
   - **Whether** you can execute: a readiness score on this account's template, next to the old four-role number, with a funnel from records found to eligible people.
   - **Can you trust the contact data?** The data quality panel: how fresh the records are, what is blocked and why, and what to re-verify.
   - **What** is missing: every seat, filled or empty, and a gap card for each empty required seat with the titles to look for, the path in, each provider the waterfall tried, and a suggestion you can **Add to buying group**.
   - **Who** to reach: up to four people in order, each with a score, a next step and reasons that show their evidence IDs. **Everyone we found** lists everyone, including suppressed people and why.
4. **What to do next.** **Select**, **Not now…** (pick a reason) or **Swap for…** another eligible person. The plan updates as you go.
5. **Execute.** **Send to Orbit** hands the selected people to GTM Orbit with the why-now and evidence. Orbit drafts; you approve there.

![Step 5: selected people sent to GTM Orbit](docs/screenshots/execute-orbit.png)

## Using the Slack bot

| Command | What you get |
| --- | --- |
| `/bgi` | Today's picks and accepted accounts, with **Accept account** or **Open** |
| `/bgi keystone` | One account: why now, readiness, what is missing, and up to four people with **Select** and **Not now** |
| `/bgi help` | The commands |

**Not now** opens a form with five fixed reasons. **Send selected to Orbit** starts the hand-off. Decisions made in Slack appear in the web cockpit and the audit trail, and the other way round. If `BGI_SELLER_SLACK_IDS` is set, only those people can decide; everyone else can look. Setup: [docs/SETUP_SLACK.md](docs/SETUP_SLACK.md).

## The demo records

Each record proves one behavior. The first two accounts start accepted.

| Account | What it shows |
| --- | --- |
| Keystone Elevator (enterprise, new logo, Account Focus #1) | **Hero run.** Readiness 88 on four roles drops to 50 on seven seats; four people recommended; three named gaps |
| Keystone Elevator, eligibility | "L. Ortega" shares Luis Ortega's email and is merged; the `service@` inbox is suppressed; Marco Bellini is eligible but not recommended, so you can swap him in |
| Keystone Elevator, validator | A scripted sentence about Renee Albright has no evidence ID and is removed (`CLAIM_REMOVED`); a cited sentence about Dana Whitfield is kept |
| Northstar Field Services (enterprise, expansion) | **Hot account, wrong people.** 21 on the template; five gaps; an opted-out champion shown but never suggested |
| Juniper Ridge Health (enterprise, expansion) | A new CIO found in public news, not yet in CRM; the intro path runs through Elena Rossi, matching Account Focus's own action |
| Cobalt Ledger (mid-market) | Call speaker "Chris M." probably matches Chris Moreno: *confirm first*, score capped at 60. A contact last engaged 68 days ago doesn't count as warm |
| Meridian Senior Living (renewal risk) | Rescue rules: executive sponsor required; the champion, silent 47 days, is flagged "Re-engage now" and nobody is routed through her |
| Pacific Crest Home Services | A procurement manager with no CRM role is classified from her title; a bounced email is suppressed |
| Quarry & Pine (no employee count) | Missing data shown as unknown: segment defaults with a note; an untitled, emailless record is blocked; nothing to recommend |
| Kestrel Biotech (SMB, deprioritized, Germany) | A five-seat SMB template, and the gate: nothing opens until the seller accepts. Cold email withheld by country rules: call or warm intro only |
| Keystone Elevator, data quality | Renee Albright last verified in March: *Re-verify before sending*. Marco Bellini sits on a catch-all domain. 80% of usable records are fresh |
| Keystone Elevator, provider waterfall | ZoomInfo fills the end-user lead seat in one step. For procurement ZoomInfo returns a catch-all, so Demandbase is tried and verifies Priya Raman. Security finds no match and costs nothing |
| Northstar Field Services, opt-out wins | ZoomInfo returns Morgan Ellis, who opted out in the CRM: ignored. Demandbase fills the champion seat instead |
| Bayview Property Management, mid-market | Apollo first: one champion verified for 1 credit; for the second, Apollo misses and ZoomInfo fills it. 2 credits per filled seat |
| Juniper Ridge Health, EMEA | Lusha, then Cognism. The IT director is only a catch-all match, so the suggestion carries a flag |
| Copperline Fiber (Canada) | CASL: email withheld without consent |

## How it works

```mermaid
flowchart LR
  AF[Account Focus: which accounts, why now] --> GATE{Seller accepts?}
  GATE -- yes --> D[Discover]
  SF[Salesforce contacts] --> D
  CALLS[Call speakers] --> D
  NEWS[Public news] --> D
  D --> R[Research and quality gates] --> C[Compose] --> V[Validate]
  C -- empty required seats --> W[Provider waterfall by region, sample data]
  W --> COCKPIT
  V --> COCKPIT[Cockpit and Slack: whether, what, who]
  COCKPIT --> ACT[Select, swap, not now]
  ACT --> ORBIT[GTM Orbit drafts; seller approves]
```

| Stage | Reads | Produces | Guardrail |
| --- | --- | --- | --- |
| Discover | Salesforce contacts, customer call speakers, public executive news | Candidate records | Seller-side speakers ignored |
| Research | Candidates | One person each, with identity, role and confidence, engagement, evidence IDs, eligibility, freshness, email status, allowed channels | Duplicate emails merged; unmatched speakers *unverified*; ineligible people suppressed before scoring; country rules applied |
| Compose | Eligible people, segment template | Scores, seats, gap cards, up to four recommendations, reasons as cited claims | Rule-based numbers; a model may only add wording |
| Validate | Claims | Kept claims | No known evidence ID → removed and logged |
| Source gaps | Empty required seats, sample provider records | One request per seat: each attempt, credits, a suggestion | Stops at the first verified match; the CRM opt-out wins; suggestions never change readiness |

One engine (`app/lib/roles.js`, `classify.js`, `engine.js`, `sourcing.js`) builds every run. Offline, the run is a snapshot file; live, `npm run engine` reads the inputs from Postgres and writes the run back, and a test checks that both runs are identical. Full logic, data model and event catalog: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Beyond the prototype

- **Real provider adapters** behind the sample waterfall's contract: ZoomInfo (GTM.AI over MCP), Demandbase, Lusha, Cognism, or a Clay table, with real email verification and CRM write-back.
- **Research agent** for public sources (leadership pages, news, job posts) that returns citations, so new people arrive with evidence.
- **Job-change triggers:** former champions as warm paths; departures as champion risk.
- **Claude via MCP:** expose `V_BUYING_GROUP` so a seller can ask "who am I missing at Keystone?" from Claude.
- **Salesforce panel:** show the seats and gaps on the account page; write selections back as opportunity contact roles.
- **A manager view** in Metabase, Hex or Streamlit over `bgi.v_readiness`: coverage by account and team.
- **Model wording:** the engine already accepts a hook that lets a model add one sentence per person; anything it writes must cite evidence or the validator removes it.
- **Snowflake or another warehouse:** the engine is plain JavaScript with no dependencies, so it can move into a warehouse procedure when one is available.

## Full setup

| System | Needed for | Guide |
| --- | --- | --- |
| Postgres | Live mode | [docs/SETUP_POSTGRES.md](docs/SETUP_POSTGRES.md) |
| Salesforce | Real record IDs (optional) | [docs/SETUP_SALESFORCE.md](docs/SETUP_SALESFORCE.md) |
| Slack | The `/bgi` bot (optional) | [docs/SETUP_SLACK.md](docs/SETUP_SLACK.md) |
| GTM Orbit | Real hand-offs (optional) | [GTM Orbit README](https://github.com/hithakishore-all/gtm-orbit) |

To change the fictional data, edit `data/generate_data.py` (or `data/base/`), then run `make data`. It rewrites the seed JSON, `salesforce/seed.apex`, `postgres/03_seed.sql` and every built file, byte for byte the same each time. To refresh *which accounts* and *why now* from an Account Focus checkout: `node app/scripts/import-account-focus.js <account_focus>/app/mock/fixtures.json`, then `make data`.

## Configuration

Copy `app/.env.example` to `app/.env`. Nothing is needed offline.

| Setting | Default | Meaning |
| --- | --- | --- |
| `BGI_MODE` | auto | `offline` or `live`; unset = live when `DATABASE_URL` is set |
| `BGI_HOST`, `BGI_PORT` | `127.0.0.1`, `3300` | Where the cockpit listens. `0.0.0.0` shares it on your network |
| `BGI_OWNER_NAME` | `Alex Rivera` | Name recorded on web decisions |
| `BGI_PUBLIC_URL` | | Link shown in Slack messages |
| `ORBIT_URL` | `http://127.0.0.1:3030` | GTM Orbit's server |
| `ORBIT_HANDOFF` | on | `off` saves hand-offs without calling Orbit |
| `DATABASE_URL` | | The app's Postgres login, ideally the least-privilege role `bgi_app`. Setting it turns on live mode |
| `BGI_ADMIN_DATABASE_URL` | `DATABASE_URL` | The owner login, used only by `npm run db:setup` and `npm run engine` |
| `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN` | | `xoxb-…` and `xapp-…` |
| `BGI_SELLER_SLACK_IDS` | everyone | Slack member IDs allowed to decide |

Command-line flags: `--offline`, `--no-slack`, `--no-orbit`, `--port=3301`, `--host=0.0.0.0`.

Settings in Postgres (`bgi.config`, JSON values): `demo_today` (pins the demo date), `max_recommended` (4), and `sourcing`: `routes` (provider order per region), `segment_routes` (order per segment and region, e.g. Apollo first for SMB and mid-market), `providers` (labels and relative credits), `fresh_days` (90), `stale_days` (180), `consent_email_countries` (`DE`, `AT`, `CA`).

## HTTP API

| Method and path | Does |
| --- | --- |
| `GET /api/health` | Mode, data date, version, Slack and Orbit status, configuration problems |
| `GET /api/cockpit` | Every account: rank, gate, segment, readiness, gaps; picks first |
| `GET /api/accounts/:key` | One account (key or name). Locked accounts return no people |
| `POST /api/accounts/:key/decision` | `{ "decision": "accepted" \| "not_now" \| "reopened" }` |
| `POST /api/accounts/:key/contacts/:id/decision` | `{ "decision": "selected" }`, `{ "decision": "rejected", "reason": "Wrong person" }`, or a swap: `{ "decision": "rejected", "reason": "Swapped", "swap_for": "<id>" }` |
| `POST /api/accounts/:key/handoff` | Sends the selected people to GTM Orbit; returns the hand-off and Orbit's answer |
| `GET /api/audit?limit=200` | Run stages, removed claims, decisions, hand-offs |
| `GET /api/reasons` | The five fixed reasons |
| `POST /api/reset` | Offline only: clears decisions |

Errors: 400 for bad input (unknown decision, missing reason, suppressed person), 404 for unknown accounts or people, 409 when the account isn't accepted yet.

## Testing

```bash
cd app && npm test
```

29 tests: segment bands and template sizes, motion and rescue rules, title classification, eligibility and dedupe, data quality gates and country rules, the provider waterfall (order by deal and region, stop at the first verified match, the CRM opt-out wins, suggestions never change readiness), adding a suggestion, the validator, every demo record above, a whole-book guardrail (no suppressed person on any slate; identical output every run), the service rules (gate, select, reject reasons, swap, hand-off, 4xx errors), the Slack layouts, generated files being up to date, and an end-to-end run that starts the real server offline on a free port and walks the whole chain through the API, including Orbit being unreachable. The last one runs live mode against a real Postgres when you point `TEST_DATABASE_URL` at a throwaway database (it drops and recreates schema `bgi` there), and is skipped otherwise.

## Project layout

```
app/
  lib/roles.js           role library, segment templates, motion adjustments, approach order
  lib/classify.js        title and call behavior -> role, with confidence
  lib/engine.js          discover, research, compose, validate, slate, readiness
  lib/sourcing.js        quality gates, freshness, channel rules by country, provider waterfall
  lib/service.js         seller rules: gate, decisions, swaps, hand-off; in-memory store (also runs in the browser)
  lib/store-postgres.js  live store; lib/db.js reads inputs and writes runs
  lib/slack.js           Slack bot (Socket Mode); lib/slack-blocks.js layouts
  lib/config.js          settings and the checks that say what is missing
  lib/data.js            loads data/seed
  public/                cockpit (plain HTML, CSS, JS)
  scripts/               db setup, engine run, fixtures, sync SQL, demo page, terminal slate, Account Focus import
  mock/fixtures.json     offline snapshot (generated)
  test/                  node:test suites
  server.js              web server and HTTP API
  slack-manifest.yml     create the Slack app from this
data/
  base/                  the shared fictional book and the Account Focus export
  generate_data.py       builds data/seed, salesforce/seed.apex, postgres/03_seed.sql
  seed/                  generated
demo/index.html          self-contained cockpit for GitHub Pages (generated)
scripts/video/           records the captioned walkthrough from the real app (make video) and builds the site page
salesforce/seed.apex     fictional accounts and contacts (generated)
scripts/export-salesforce.sh
postgres/01…06           schema, views, seed, app role, checks, Salesforce sync
docs/                    setup guides, architecture, troubleshooting, screenshots
```

## Security and data handling

- Fictional data only; `.example` emails.
- Suppressed people can't be selected through any interface; roles come from work signals only.
- Every reason cites evidence; uncited claims are removed and logged.
- Secrets stay in `app/.env`, which is git-ignored. In Postgres the app logs in as `bgi_app`, which can only read runs and write decisions, hand-offs and audit; you set its password yourself.
- The server binds to 127.0.0.1 by default; Slack uses Socket Mode (no inbound URL).
- Details and how to report a problem: [SECURITY.md](SECURITY.md).

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Port 3300 is in use` | `npm run offline -- --port=3301` |
| "Accept … first" when selecting someone | Accept the account in step 1: that's the gate |
| "GTM Orbit is not running" | Start Orbit, or set `ORBIT_HANDOFF=off`; the hand-off is saved either way |
| `Configuration is incomplete` | The log names the setting and the doc step that fixes it |
| `No run yet` in live mode | `cd app && npm run engine` |
| Tests say a generated file is out of date | `cd app && npm run build` |

Everything else: [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

## FAQ and known limitations

**Is the data real?** No. Every company, person, call and number is invented.

**Does it use AI?** The numbers are rules, on purpose, and the wording is scripted. The engine has a hook for a model to add one sentence per person; whatever it writes must cite evidence or the validator removes it. A model isn't wired in yet.

**Has live mode been tested?** Yes, on Postgres 16: the test suite loads the schema, builds a run that matches the offline run exactly, logs in as the least-privilege `bgi_app` role and walks the whole decision chain. It hasn't been run on Neon or Supabase specifically. The Slack bot's layouts are tested, but the bot hasn't been run against a live workspace.

**Where do new contacts come from?** CRM contacts, call recordings and public news first. For required seats that are still empty, a provider waterfall (ZoomInfo, Demandbase and Apollo in North America, Lusha and Cognism in EMEA) suggests people. In the prototype the provider results are fictional sample data; no provider is called. See [Contact sourcing and data quality](#contact-sourcing-and-data-quality).

**Why up to four?** Sellers act on a short list; the full template stays visible as coverage. Whether four should scale by segment is an open question.

**Known limitations:** offline decisions reset on restart; provider results are sample data and no real provider or email verifier is called; an added suggestion isn't written back to a CRM; country rules cover cold email by country only, not every national nuance (legal review sets the final rules); identity matching is deliberately narrow (same first name and last initial, one match); weights aren't tuned from feedback yet.

## License

© 2026 Hitha Kishore. All rights reserved. This repository is shared for portfolio viewing only; no permission is granted to copy, modify, distribute or use it without written consent. See [LICENSE](LICENSE). Versions published before December 7, 2026 were released under Apache 2.0.
