# Architecture

Buying Group Intelligence answers *who to contact* and *what to do next* for the accounts a seller has accepted. It sits between Account Focus (*which accounts*, *why now*) and GTM Orbit (*execute*).

## Components

```mermaid
flowchart LR
  subgraph Sources
    SF[Salesforce contacts]
    CALLS[Call speakers]
    NEWS[Public news]
    AF[Account Focus run]
  end
  subgraph Engine["Engine: app/lib roles.js + classify.js + engine.js"]
    D[Discover] --> R[Research] --> C[Compose] --> V[Validate]
  end
  SF --> D
  CALLS --> D
  NEWS --> D
  AF --> D
  V --> RUN[(Run: bgi.run in Postgres, or mock/fixtures.json)]
  RUN --> SVC[Service rules: app/lib/service.js]
  SVC --> WEB[Web cockpit + HTTP API]
  SVC --> SLACK[Slack bot /bgi]
  SVC --> DEC[(Decisions, hand-offs, audit)]
  SVC -->|POST /api/runs| ORBIT[GTM Orbit]
```

| Component | File(s) | Runs in |
| --- | --- | --- |
| Role library, segment templates, motion adjustments, approach order | `app/lib/roles.js` | Node |
| Title and call-behavior role classification | `app/lib/classify.js` | Node |
| Engine: discover, resolve, profile and permit, score, compose, validate, slate, readiness | `app/lib/engine.js` | Node |
| Service rules: gate, decisions, swaps, hand-off, audit; in-memory store | `app/lib/service.js` | Node, browser (demo page) |
| Live store; reading inputs and writing runs | `app/lib/store-postgres.js`, `app/lib/db.js` | Node |
| Web server and HTTP API | `app/server.js` | Node |
| Slack bot | `app/lib/slack.js`, `app/lib/slack-blocks.js` | Node |
| Setup and engine run | `app/scripts/db-setup.js` (`npm run db:setup`), `app/scripts/run-engine.js` (`npm run engine`) | Node |
| Seed data, Apex seed, Postgres seed | `data/generate_data.py` | Python |

**One engine, two places to keep the run.** Offline, `scripts/build-fixtures.js` writes the run to `mock/fixtures.json`. Live, `npm run engine` reads the inputs from Postgres in their source order, runs the same engine and writes `bgi.run`. A test checks that the Postgres run equals the offline run.

## The four stages

| Stage | Reads | Produces | Guardrail |
| --- | --- | --- | --- |
| Discover | Salesforce contacts, customer-side call speakers, public executive-change news | Candidate records per account | Seller-side speakers are ignored |
| Research | Candidates | One person each: identity, title, function, seniority, role and confidence, engagement, evidence IDs, eligibility | Duplicate emails merge; unmatched speakers are *unverified*; opted-out, departed, shared-inbox, bounced and incomplete records are suppressed before scoring |
| Compose | Eligible people, the account's template | Scores, filled seats, gap cards, up to four recommendations, reasons as claims with evidence IDs | Numbers are rule-based; a model may only add wording |
| Validate | Claims | Kept claims | A claim with no evidence ID, or one that isn't known for this account, is removed and logged as `CLAIM_REMOVED` |

## Decision logic

### Segment templates

Segment comes from the account's `segment` field when set, otherwise from `employees`. A missing count defaults to mid-market with a note.

| Segment | Employees | Seats (new logo) |
| --- | --- | --- |
| SMB | under 200 | 5: economic buyer, champion, technical evaluator, end-user lead, implementer/admin |
| Mid-market | 200–999 | 6: economic buyer, executive sponsor, champion, technical evaluator, end-user lead, procurement |
| Enterprise | 1,000–9,999 | 7: mid-market + security and risk |
| Strategic | 10,000+ | 9: enterprise + legal + a second champion |

| Motion | Adjustment |
| --- | --- |
| Expansion | Adds a second champion in the new team (not SMB); procurement optional; implementer/admin optional |
| Renewal risk (rescue) | Executive sponsor and implementer/admin required; technical evaluator optional; "warm" means engaged within 30 days, not 60 |
| AI features in the deal (`ai_deal` on the account, `?ai=1`, `--ai`) | Security and risk required from mid-market up; legal from enterprise up |

### Role classification

1. A role the AE assigned in Salesforce wins (confidence 0.95).
2. Otherwise ordered title rules (CFO and Controller → economic buyer; Procurement → procurement; CISO and Security → security and risk; Counsel → legal; C-level and SVP → executive sponsor; VP → executive sponsor at 0.65; IT Director and Architect → technical evaluator; Systems Analyst and Admin → implementer/admin; Director and Head of → champion; Manager and Lead → end-user lead).
3. What a person said on a call confirms the role (+0.05) or sets it when the title is vague (budget → economic buyer; process → procurement; pain, commitment, interest → champion).
4. Seats only take people with role confidence of at least 0.6.

### Score (0–100)

| Factor | Computed as | SMB | Enterprise |
| --- | --- | --- | --- |
| Role fit | Role confidence | 20 | 20 |
| Authority | 1 − 0.25 × levels between seniority and the role's ideal level (one level higher in SMB) | 15 | 25 |
| Engagement | 1 within 30 days, 0.7 within 60, 0.3 within 120, else 0 | 30 | 15 |
| Relevance | Strongest call or news signal tied to the person | 15 | 20 |
| Reachability | 0.7 for an email, +0.3 if phone is allowed; 0.2 for a public-only person | 15 | 10 |
| Timing | 1 if new in role within 90 days | 5 | 10 |

Mid-market averages the two columns; strategic uses enterprise. An unverified identity caps the score at 60.

### Slate, recommendations and readiness

- Required seats first, then optional ones. Each seat takes the highest-scoring eligible person in that role not already seated. An empty required seat becomes a gap card (titles to look for, path in); an empty optional seat is dropped.
- Seat states: `keep_warm` (engaged within the window), `reach_out`, `confirm` (unverified identity), `gap`.
- Paths: confirm identity first; in a rescue, "Re-engage now: silent N days" for the champion; otherwise "Intro via" the warm champion (or anyone warm, or a senior known contact outside rescues), else direct email.
- Order: a warm champion first, then the motion's role order, people before gaps.
- **Who:** up to four seated people in slate order. If fewer seats are filled, the best remaining eligible people are added as *connectors* ("Ask who the economic buyer is").
- **Whether:** readiness = engaged 1, reach out or confirm 0.5, gap 0, averaged over required seats. The old four-fixed-role number is kept beside it. ≥ 60 *can execute*, 40–59 *can start, but key seats are thin*, < 40 *not yet: multithread*.

### Data quality and sourcing

Rules and rationale: [SOURCING.md](SOURCING.md). Code: `app/lib/sourcing.js`, called from `engine.js`.

- **Gates** run in `profile()`: blocking reasons set `blocked`; warnings go to `quality.flags` (`Re-verify before sending` past `stale_days`, `Re-verify in the next batch` past `fresh_days`, catch-all or unknown email). Freshness uses the later of `last_verified` and `last_engaged`.
- **Channel rules:** for a country in `consent_email_countries`, email is removed from `channels` unless the record has `consent`; the next step becomes "Call or warm intro (country rules)" and reachability scores 0.4 instead of 1.
- **Waterfall** runs after the slate, once per required gap seat, over `sourcing.segment_routes[segment][region]` when set (SMB and mid-market in North America start with Apollo), else `sourcing.routes[region]`. A record matches when its title classifies to the seat's role. Results per attempt: `match`, `risky` (catch-all, keep looking), `no_match` (no credits), `blocked` (opted out or blocked in the CRM), `in_crm`, `invalid`. The first `match` stops; with none, the first `risky` is suggested with a flag. The suggestion is attached to the gap (`what[].suggestion`) and never changes readiness.
- **Adding a suggestion** records a `selected` decision for its `PRV-…` id; the person joins the list as `added`, and the hand-off carries `source`, `channels` and `checks`.

## Seller workflow (state)

```mermaid
stateDiagram-v2
  [*] --> NotPicked
  [*] --> Awaiting: in Account Focus's picks
  NotPicked --> Accepted: Accept account
  Awaiting --> Accepted: Accept account
  Awaiting --> NotNow: Not now
  NotNow --> Accepted: Accept account
  Accepted --> Reopened: Undo
  Reopened --> Accepted: Accept account
  state Accepted {
    [*] --> Recommended
    Recommended --> Selected: Select
    Recommended --> Rejected: Not now + reason
    Recommended --> Swapped: Swap for another eligible person
    Selected --> SentToOrbit: Send to Orbit
  }
```

The latest decision wins, per account and per person. The buying group, contact decisions and the hand-off all refuse an account that isn't accepted (HTTP 409).

## Data model (Postgres, schema `bgi`)

| Table | Purpose |
| --- | --- |
| `bgi.account`, `bgi.contact`, `bgi.signal`, `bgi.draft` | Inputs as jsonb, keyed by account key, contact ID and evidence ID. Contacts carry `country`, `last_verified` and `email_status` |
| `bgi.provider_record` | Sample enrichment results (ZoomInfo, Demandbase, Lusha, Cognism), used only for empty required seats. Fictional |
| `bgi.account_focus` | Which accounts and why now, exported from Account Focus |
| `bgi.config` | `demo_today`, `max_recommended`, `sourcing` (jsonb values) |
| `bgi.run` | One row per run; the whole result as `PAYLOAD` |
| `bgi.decision` | Seller decisions: account (person null) and person |
| `bgi.handoff` | Selected people sent to Orbit, with cited reasons |
| `bgi.audit` | Run stages, removed claims, decisions, hand-offs |

### The governed view agents read: `bgi.v_buying_group`

One row per seat, from the latest run. Every fact carries its date, its sources and its evidence IDs.

| Column | Meaning |
| --- | --- |
| `as_of` | Run date |
| `account_key`, `account_name`, `segment` | The account |
| `seat_order`, `role`, `required` | The seat |
| `state` | `keep_warm`, `reach_out`, `confirm` or `gap` |
| `person_id`, `person_name`, `title`, `score` | Who fills it (null for a gap) |
| `role_confidence`, `role_basis` | How sure, and why |
| `next_step`, `look_for` | The path in; for gaps, the titles to look for |
| `why` | Validated reasons |
| `evidence`, `sources`, `identity` | Evidence IDs, source systems, verified or unverified |

Other views: `v_readiness` (whether, per account, with the gate), `v_recommended` (who, for accepted accounts, with decisions), `v_data_quality` (fresh, aging, stale, blocked and risky counts per account), `v_sourcing_attempt` (one row per provider attempt for each empty seat, with credits), `v_account_gate`, `v_contact_decision`, `v_decision_summary`, `v_latest_run`.

### Evidence ID patterns

| Pattern | Source | Example |
| --- | --- | --- |
| `SFDC-<contact id>` | Salesforce contact record | `SFDC-003ORB000000081AAA` |
| `GONG-<call>#<segment>` | A call segment with its speaker | `GONG-9120#4` |
| `PUB-NEWS-…`, `PUB-ER-…`, `PUB-LTR-…`, `PUB-JOBS-…` | News, earnings calls, shareholder letters, job posts | `PUB-NEWS-0024-01` |
| `SF-OPP-…` | Salesforce opportunity events (from Account Focus's why-now) | `SF-OPP-006ORB000000031AAA` |

## One account's JSON (HTTP `GET /api/accounts/:key`, accepted)

```json
{
  "key": "GTM-0024",
  "account": { "name": "Keystone Elevator Services", "employees": 4200, "motion": "New logo" },
  "segment": { "key": "enterprise", "label": "Enterprise", "source": "employees" },
  "where": { "rank": 1, "picked": true, "scores": { "P": 88 }, "action": { "kind": "Pursue" }, "why": "…", "refs": ["GONG-9120#4"] },
  "gate": "accepted", "locked": false,
  "whether": { "template": 50, "legacy_four_roles": 88, "seats_required": 7, "seats_engaged": 3, "gaps": 3, "verdict": { "level": "partial" } },
  "what": [{ "role": "end_user_lead", "label": "End-user lead", "look_for": "…", "path": "Ask Luis Ortega who this is" }],
  "who": [{ "rank": 1, "person": "003ORB000000082AAA", "name": "Luis Ortega", "state": "keep_warm", "score": 77,
            "why_claims": [{ "text": "Champion (assigned by the AE in Salesforce)", "refs": ["SFDC-003ORB000000082AAA"] }], "decision": null }],
  "selected": [],
  "eligibility": { "found": 7, "eligible": 5, "suppressed": [{ "name": "Service Desk", "reason": "Shared inbox, not a person" }], "duplicates": [] }
}
```

A locked account returns `where`, `gate`, `locked: true`, `template` and `readiness_preview`, but no people.

## Event catalog (`bgi.audit`, `GET /api/audit`)

| Event | Actor | When |
| --- | --- | --- |
| `RUN_STARTED`, `DISCOVER`, `RESEARCH`, `COMPOSE`, `DATA_QUALITY`, `SOURCE_GAPS`, `VALIDATE` | bgi | Each run stage, with counts (`SOURCE_GAPS`: empty seats sent to the sample waterfall, verified matches, credits) |
| `CLAIM_REMOVED` | validator | A claim had no known evidence ID |
| `ACCOUNT_ACCEPTED`, `ACCOUNT_NOT_NOW`, `ACCOUNT_REOPENED` | seller | Account gate decisions |
| `CONTACT_SELECTED`, `CONTACT_REJECTED`, `CONTACT_SWAPPED` | seller | Person decisions (rejections carry a reason; adding a provider suggestion is a `CONTACT_SELECTED` reading "Added … from …") |
| `HANDOFF_TO_ORBIT` | seller | Selected people sent to Orbit |
| `ORBIT_RUN_STARTED`, `ORBIT_NOT_REACHED` | bgi | Orbit's answer |

## Security model

- The app logs in as `bgi_app` (`postgres/04_app_role.sql`): `SELECT` on runs and views, `SELECT, INSERT` on decisions and audit, `INSERT` on hand-offs. It can't change inputs, runs or past decisions; a test checks this. You set its password yourself with `\password`.
- Setup and engine runs use the owner login (`BGI_ADMIN_DATABASE_URL`), only from your machine.
- Suppressed people are rejected by the service layer whatever the interface (400).
- Slack: Socket Mode (no public URL); `BGI_SELLER_SLACK_IDS` limits who can decide.
- Web: binds to 127.0.0.1 unless `BGI_HOST` is set; bodies capped at 20 KB; static files can't leave `public/`.

## Design decisions

| Decision | Why |
| --- | --- |
| Roles before people; templates by segment and motion | A big account with four engaged people can still be thin; fixed roles hide it |
| Up to four recommendations, the full template as coverage | Sellers act on a short list; managers and RevOps need the whole picture |
| A gate tied to Account Focus acceptance | Contact work follows commitment to the account; it keeps the chain coherent |
| Claims carry evidence IDs; a validator removes the rest | The same "cited or removed" rule as Account Focus; trust comes from the receipts |
| One engine for offline and live; inputs keep their source order | A run from Postgres is identical to the offline run, so demos, tests and live can't drift apart |
| Providers as inputs, not the product | A sample waterfall (ZoomInfo, Demandbase, Apollo, Lusha, Cognism, run by an orchestrator such as Clay) fills empty seats only; the decision logic stays ours |
| Connectors when seats are thin | A known person who can open the door is more useful than an empty list |
