# Buying Group Intelligence

**Best for enterprise GTM. Goes beyond contact discovery to buying-group coverage, persona fit and stakeholder gaps.** Part of [GTM Orbit](https://github.com/hithakishore-all/gtm-orbit), right after [Account Focus](https://github.com/hithakishore-all/account_focus).

Account Focus tells a seller *which accounts* deserve attention today and *why now*. Buying Group Intelligence takes the accounts the seller accepts and answers the next questions: **whether** they can execute, **what** is missing from the buying group, and **who** to reach first, with every reason tied to evidence. Selected people go to GTM Orbit, which drafts outreach for the seller to approve. Together they form one decision chain:

**Which accounts → Why now → Who to contact → What to do next → Execute through GTM Orbit**

![The cockpit: Keystone Elevator's buying group, readiness and gaps](docs/screenshots/who-to-contact.png)

> All companies, people and numbers in this repo are fictional. Emails use the `.example` domain. The accounts are the same fictional book Account Focus and GTM Orbit use.

## Contents

- [Why this exists](#why-this-exists)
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
| Permission before scoring | Opted-out, bounced, departed, shared-inbox and incomplete records are shown with the reason and never recommended |
| Cited or removed | Every reason carries evidence IDs; the validator removes the rest |
| Four, not forty | Up to four people to act on now; the full template stays visible as coverage |
| Numbers are deterministic | A model may add wording, never set a score |
| The seller decides | Nothing is sent to a buyer from here; GTM Orbit drafts and the seller approves |

## Try it in 2 minutes, no accounts needed

You need [Node.js 20 or newer](https://nodejs.org/) and git.

```bash
git clone https://github.com/hithakishore-all/buying_group_intelligence.git
cd buying_group_intelligence/app
npm ci
npm run offline
```

Open **http://127.0.0.1:3300**. Keystone Elevator opens first, already accepted.

No git? Download the ZIP from the green **Code** button on GitHub, unzip it, and run the last three commands in the `app` folder. No Node at all? Open [`demo/index.html`](demo/index.html) in a browser: the same cockpit with the data built in, no server needed.

## Ways to run it

| Mode | Command | Needs | Decisions are kept |
| --- | --- | --- | --- |
| Offline | `npm run offline` | Node only | In memory until restart (**Reset demo** clears them) |
| Offline + Slack | `npm run offline` with Slack tokens in `app/.env` | A Slack workspace | In memory |
| Live | `npm start` with Snowflake settings in `app/.env` | Snowflake (Salesforce optional) | In Snowflake (`BGI_DECISION`) |
| Demo page | open `demo/index.html` | A browser | In that browser |
| Terminal | `npm run slate -- keystone` | Node only | Read-only |

To hand off to GTM Orbit for real, run Orbit too (it listens on 3030); otherwise the hand-off is saved and the cockpit says Orbit isn't running.

## Using the web cockpit

The page follows the decision chain from top to bottom.

1. **Which accounts.** The left list shows Account Focus's picks for today first, then the rest of the book. Each pick shows *Awaiting you*, *Accepted* or *Not now*. Step 1 shows Account Focus's priority, attractiveness, momentum and confidence, with **Accept account** and **Not now**.
2. **Why now.** Account Focus's cited reason, its suggested action and the evidence IDs.
3. **Who to contact.** Opens only after you accept the account.
   - **Whether** you can execute: a readiness score on this account's template, next to the old four-role number, with a funnel from records found to eligible people.
   - **What** is missing: every seat, filled or empty, and a gap card for each empty required seat with the titles to look for and the path in.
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
| Kestrel Biotech (SMB, deprioritized) | A five-seat SMB template, and the gate: nothing opens until the seller accepts |

## How it works

```mermaid
flowchart LR
  AF[Account Focus: which accounts, why now] --> GATE{Seller accepts?}
  GATE -- yes --> D[Discover]
  SF[Salesforce contacts] --> D
  CALLS[Call speakers] --> D
  NEWS[Public news] --> D
  D --> R[Research] --> C[Compose] --> V[Validate]
  V --> COCKPIT[Cockpit and Slack: whether, what, who]
  COCKPIT --> ACT[Select, swap, not now]
  ACT --> ORBIT[GTM Orbit drafts; seller approves]
```

| Stage | Reads | Produces | Guardrail |
| --- | --- | --- | --- |
| Discover | Salesforce contacts, customer call speakers, public executive news | Candidate records | Seller-side speakers ignored |
| Research | Candidates | One person each, with identity, role and confidence, engagement, evidence IDs, eligibility | Duplicate emails merged; unmatched speakers *unverified*; ineligible people suppressed before scoring |
| Compose | Eligible people, segment template | Scores, seats, gap cards, up to four recommendations, reasons as cited claims | Rule-based numbers; a model may only add wording |
| Validate | Claims | Kept claims | No known evidence ID → removed and logged |

The same engine (`app/lib/roles.js`, `classify.js`, `engine.js`) runs in Node for offline mode and the tests, and inside Snowflake as `SP_BUILD_BUYING_GROUPS`, generated from those files. Full logic, data model and event catalog: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Beyond the prototype

- **Contact-provider waterfall** for empty seats only: Apollo (MCP), ZoomInfo (GTM.AI), or a Clay waterfall, behind one adapter.
- **Research agent** for public sources (leadership pages, news, job posts) that returns citations, so new people arrive with evidence.
- **Job-change triggers:** former champions as warm paths; departures as champion risk.
- **Claude via MCP:** expose `V_BUYING_GROUP` so a seller can ask "who am I missing at Keystone?" from Claude.
- **Salesforce panel:** show the seats and gaps on the account page; write selections back as opportunity contact roles.
- **Streamlit in Snowflake** or Hex for managers: coverage by account and team.
- **A live model via Cortex:** `CALL SP_BUILD_BUYING_GROUPS('cortex')` adds one model sentence per person, still validated.

## Full setup

| System | Needed for | Guide |
| --- | --- | --- |
| Snowflake | Live mode | [docs/SETUP_SNOWFLAKE.md](docs/SETUP_SNOWFLAKE.md) |
| Salesforce | Real record IDs (optional) | [docs/SETUP_SALESFORCE.md](docs/SETUP_SALESFORCE.md) |
| Slack | The `/bgi` bot (optional) | [docs/SETUP_SLACK.md](docs/SETUP_SLACK.md) |
| GTM Orbit | Real hand-offs (optional) | [GTM Orbit README](https://github.com/hithakishore-all/gtm-orbit) |

To change the fictional data, edit `data/generate_data.py` (or `data/base/`), then run `make data`. It rewrites the seed JSON, `salesforce/seed.apex`, `snowflake/04_seed.sql` and every built file, byte for byte the same each time. To refresh *which accounts* and *why now* from an Account Focus checkout: `node app/scripts/import-account-focus.js <account_focus>/app/mock/fixtures.json`, then `make data`.

## Configuration

Copy `app/.env.example` to `app/.env`. Nothing is needed offline.

| Setting | Default | Meaning |
| --- | --- | --- |
| `BGI_MODE` | auto | `offline` or `live`; unset = live when `SNOWFLAKE_ACCOUNT` is set |
| `BGI_HOST`, `BGI_PORT` | `127.0.0.1`, `3300` | Where the cockpit listens. `0.0.0.0` shares it on your network |
| `BGI_OWNER_NAME` | `Alex Rivera` | Name recorded on web decisions |
| `BGI_PUBLIC_URL` | | Link shown in Slack messages |
| `ORBIT_URL` | `http://127.0.0.1:3030` | GTM Orbit's server |
| `ORBIT_HANDOFF` | on | `off` saves hand-offs without calling Orbit |
| `SNOWFLAKE_ACCOUNT`, `SNOWFLAKE_USER`, `SNOWFLAKE_PRIVATE_KEY_PATH`, `SNOWFLAKE_PRIVATE_KEY_PASSPHRASE` | | Live login (key pair) |
| `SNOWFLAKE_ROLE`, `SNOWFLAKE_WAREHOUSE`, `SNOWFLAKE_DATABASE`, `SNOWFLAKE_SCHEMA` | `BGI_APP`, `BGI_WH`, `BUYING_GROUP_INTEL`, `CORE` | Where the app reads and writes |
| `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN` | | `xoxb-…` and `xapp-…` |
| `BGI_SELLER_SLACK_IDS` | everyone | Slack member IDs allowed to decide |

Command-line flags: `--offline`, `--no-slack`, `--no-orbit`, `--port=3301`, `--host=0.0.0.0`.

Settings in Snowflake (`BGI_CONFIG`, JSON values): `demo_today` (pins the demo date), `model` (`scripted` or `cortex`), `cortex_model`, `max_recommended` (4).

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

24 tests: segment bands and template sizes, motion and rescue rules, title classification, eligibility and dedupe, the validator, every demo record above, a whole-book guardrail (no suppressed person on any slate; identical output every run), the service rules (gate, select, reject reasons, swap, hand-off, 4xx errors), the Slack layouts, generated files being up to date, and an end-to-end run that starts the real server offline on a free port and walks the whole chain through the API, including Orbit being unreachable.

## Project layout

```
app/
  lib/roles.js           role library, segment templates, motion adjustments, approach order
  lib/classify.js        title and call behavior -> role, with confidence
  lib/engine.js          discover, research, compose, validate, slate, readiness (also runs in Snowflake)
  lib/service.js         seller rules: gate, decisions, swaps, hand-off; in-memory store (also runs in the browser)
  lib/store-snowflake.js live store (key-pair service user)
  lib/slack.js           Slack bot (Socket Mode); lib/slack-blocks.js layouts
  lib/config.js          settings and the checks that say what is missing
  lib/data.js            loads data/seed
  public/                cockpit (plain HTML, CSS, JS)
  scripts/               fixtures, Snowflake procedure, sync SQL, demo page, terminal slate, Account Focus import
  mock/fixtures.json     offline snapshot (generated)
  test/                  node:test suites
  server.js              web server and HTTP API
  slack-manifest.yml     create the Slack app from this
data/
  base/                  the shared fictional book and the Account Focus export
  generate_data.py       builds data/seed, salesforce/seed.apex, snowflake/04_seed.sql
  seed/                  generated
demo/index.html          self-contained cockpit for GitHub Pages (generated)
salesforce/seed.apex     fictional accounts and contacts (generated)
scripts/export-salesforce.sh
snowflake/01…09          setup, tables, views, seed, engine, service user, checks, sync, Account Focus link
docs/                    setup guides, architecture, troubleshooting, screenshots
```

## Security and data handling

- Fictional data only; `.example` emails.
- Suppressed people can't be selected through any interface; roles come from work signals only.
- Every reason cites evidence; uncited claims are removed and logged.
- Secrets stay in `app/.env` and `app/.keys/`, both git-ignored. Snowflake uses a key-pair service user with a least-privilege role.
- The server binds to 127.0.0.1 by default; Slack uses Socket Mode (no inbound URL).
- Details and how to report a problem: [SECURITY.md](SECURITY.md).

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Port 3300 is in use` | `npm run offline -- --port=3301` |
| "Accept … first" when selecting someone | Accept the account in step 1: that's the gate |
| "GTM Orbit is not running" | Start Orbit, or set `ORBIT_HANDOFF=off`; the hand-off is saved either way |
| `Configuration is incomplete` | The log names the setting and the doc step that fixes it |
| Tests say a generated file is out of date | `cd app && npm run build` |

Everything else: [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

## FAQ and known limitations

**Is the data real?** No. Every company, person, call and number is invented.

**Does it use AI?** The numbers are rules, on purpose. Wording is scripted by default; in Snowflake, `'cortex'` mode lets a model add one sentence per person, which must cite evidence or it's removed. Trial Snowflake accounts block Cortex, so scripted mode is the default.

**Has the Snowflake side run on a live account?** Not yet. The procedure is generated from the tested engine and its body has been run against a stand-in Snowflake, producing an identical result to Node, but the SQL hasn't run on a real account. The Slack bot's layouts are tested; the bot hasn't been run against a live workspace either.

**Where do new contacts come from?** Today: Salesforce, call speakers and public news in the demo data. Contact providers (Apollo, ZoomInfo, Clay) are the next step, behind a waterfall that only runs for empty seats.

**Why up to four?** Sellers act on a short list; the full template stays visible as coverage. Whether four should scale by segment is an open question.

**Known limitations:** offline decisions reset on restart; regional contact rules (EU and UK lawful basis) aren't built yet; identity matching is deliberately narrow (same first name and last initial, one match); weights aren't tuned from feedback yet.

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
