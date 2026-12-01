# Contact sourcing and data quality

How contacts reach Buying Group Intelligence (BGI), how they are checked, and how outside providers fill the seats the CRM can't. This is a prototype: every company, person and provider record is fictional sample data, and vendor names describe common market options, not partnerships.

## The approach in one line

The CRM comes first, every contact passes the same quality gates, and outside providers are used only for required seats that are still empty: tried in a set order by region, stopping at the first verified match.

## How the products plug together

```
GTM Orbit (shared CRM record per person, signals, audit)
   │
   ├─ Account Focus ........ which accounts, why now; the seller accepts or passes
   ├─ Buying Group Intel ... who to contact: quality gates, buying-group fit, up to 4 people, gaps named,
   │                         provider suggestions for empty seats
   └─ GTM Orbit execution .. briefs, sequences, tasks; the seller approves every send
         └─ replies, bounces and meetings flow back and shape the next ranking
```

BGI opens an account only after the seller accepts it in Account Focus, and nothing leaves BGI without a seller choosing it.

## Pipeline

```mermaid
flowchart LR
  CRM[CRM contacts] --> G[Quality gates]
  G --> F[Fit to seats]
  F --> S[Recommended slate]
  F -- empty required seat --> R[Region router]
  R --> W[Provider waterfall via orchestrator]
  W --> V[Verify, write back to CRM]
  V -- seller adds --> G
```

## Quality gates

Every contact passes the same checks before scoring, whatever its source (`app/lib/engine.js` `profile`, `app/lib/sourcing.js`).

| Gate | Check | Type | What BGI does |
| --- | --- | --- | --- |
| Opted out | Email opt-out on the CRM record | Blocking | Never recommended. The opt-out wins over any provider record |
| Hard bounce | Last send bounced | Blocking | Not recommended until a new address is verified |
| Failed verification | `email_status = invalid` | Blocking | Same |
| Left the company | Job-change flag | Blocking | Removed from the buying group |
| Shared inbox | info@, support@, service@ … | Blocking | Never treated as a person |
| Duplicate | Same email on two records | Merge | One record kept, the other noted |
| Incomplete | No title and no email | Blocking | Shown so someone can fix it |
| Stale | Verified more than 180 days ago | Warning | Recommended with "Re-verify before sending" |
| Aging | Verified 91 to 180 days ago | Warning | "Re-verify in the next batch" |
| Risky email | Catch-all or unknown | Warning | One-to-one outreach only |
| Channel rule | Country rules | Limits channels | Germany, Austria, Canada: email withheld without consent; call or warm intro |

Freshness uses the later of `last_verified` and `last_engaged`. At roughly 2% decay a month, about one record in eight is wrong after six months, so 90 and 180 days are the proposed windows (`bgi.config` → `sourcing.fresh_days`, `stale_days`).

Each account shows a **data quality panel**: the share of usable contacts that are fresh, counts of aging, stale, blocked and risky records, and every check with the action it needs.

## Provider waterfall

Runs only for required seats still empty after the CRM pass.

Provider order follows the deal as well as the region. Credits are relative sample costs per returned record (Apollo 1, Lusha 2, ZoomInfo 3, Demandbase 3, Cognism 3), not real prices.

| Region and deal | Order | Why |
| --- | --- | --- |
| North America, enterprise and strategic | ZoomInfo, then Demandbase, then Apollo | Deepest coverage first; Demandbase is built to fill buying-group roles; Apollo is the low-cost fallback |
| North America, SMB and mid-market | Apollo, then ZoomInfo, then Demandbase | A smaller deal can't carry premium data costs: start with the lowest-cost provider and escalate only on a miss |
| EMEA | Lusha, then Cognism | Built for European data rules; Cognism adds do-not-call screening |
| APAC and other | ZoomInfo, then Lusha | No provider is strong everywhere; what's left stays a named gap |

Rules for every run:

1. A provider record matches a seat when its title classifies to that seat's role.
2. **Stop at the first verified match.** A catch-all email is kept as "risky" and the search continues; if nothing verifies, the risky match is suggested with a flag.
3. **The CRM wins.** If a provider returns someone who is opted out or blocked in the CRM, the record is ignored. If they are already in the CRM, the CRM record is used.
4. **Record every attempt:** provider, result, credits. No match costs nothing.
5. **Suggestions only.** A provider-found person appears on the gap card. It never changes readiness and is never contacted until the seller clicks **Add to buying group**. In production the record is then written to the CRM and passes the gates again.

The orchestrator (Clay or a small internal service) owns provider order, keys and credits, so swapping a provider is configuration (`bgi.config` → `sourcing.routes`, `sourcing.providers`), not code. The same request works from an agent over MCP (for example ZoomInfo's GTM.AI); the result still re-enters the gates and waits for the seller.

The prototype runs the sample waterfall for every account in the nightly run so the demo is complete. In production it should run when the seller accepts the account, so spend follows decisions.

## Where Apollo fits

Apollo is a broad, low-cost contact database with its own outreach tools and an official MCP server. Independent 2026 comparisons agree on its shape: strongest for SMB and mid-market contacts in North America; thinner than ZoomInfo for senior enterprise buyers, direct dials and European markets. That decides its place here.

| Where | Role for Apollo | Status | Why |
| --- | --- | --- | --- |
| North America, SMB and mid-market seats | **First** provider | Built (sample data) | Good coverage for smaller companies at a fraction of the cost; premium providers run only on a miss |
| North America, enterprise and strategic seats | **Last** fallback | Built (sample data) | Senior enterprise roles are where ZoomInfo and Demandbase are deepest; Apollo picks up what they miss cheaply |
| EMEA | Not in the route | By design | Thinner European coverage and fewer do-not-call lists screened; Lusha and Cognism are built for European data rules |
| Calls-only seats (Germany, Austria, Canada without consent) | Not preferred | Next | The seat needs a verified phone; Apollo's mobile reveals cost several credits each and trail on direct dials |
| Agents | Data source over MCP (`https://mcp.apollo.io/mcp`) | Next | The same "fill this seat" request can run from an agent; its result still re-enters the gates and waits for the seller |
| Signals | Job-change tracking | Planned | A champion who moves companies becomes a lead at the new account |
| Execution | Sequences, as an alternative to GTM Orbit's outreach | Not planned | Orbit stays the execution layer so approvals and audit stay in one place |

**Guardrail that comes with cheapest-first.** Some practitioners warn that a cheap first provider can raise bounce rates, because the first plausible answer stops the search. So an Apollo email counts as a match only after it passes verification; a catch-all or unverified email keeps the search going, exactly as for every other provider.

## Compliance by region

| Region | Cold B2B email | What BGI sets |
| --- | --- | --- |
| United States | Allowed with opt-out (CAN-SPAM) | Email and call; honour do-not-call and California deletion requests |
| Canada | Needs express or implied consent (CASL) | Email only with consent on file; otherwise call or warm intro |
| United Kingdom | Allowed to company addresses with opt-out (PECR); sole traders need consent | Email and call, documented legitimate interest; screen TPS/CTPS |
| France, Netherlands, Ireland, Nordics | Generally allowed to business addresses with opt-out | Email and call, documented legitimate interest |
| Germany, Austria | Prior consent generally required, even B2B (UWG §7) | Call or warm intro only, unless consent is on file |

This is a product design, not legal advice. Each company's legal team sets the final rules.

## Where to see it

| Account | What it shows |
| --- | --- |
| Bayview Property Management (mid-market) | Apollo first: the first champion is verified for 1 credit. Apollo has no second champion, so the search escalates to ZoomInfo. 4 credits, 2 per filled seat |
| Northstar Field Services, end-user lead | ZoomInfo and Demandbase miss; Apollo, the enterprise fallback, finds Marcus Webb |
| Keystone Elevator | Renee Albright verified in March: *Re-verify before sending*. Marco Bellini on a catch-all domain. Data quality 80% fresh. ZoomInfo fills the end-user lead seat in one step; for procurement ZoomInfo returns a catch-all, so Demandbase is tried and verifies Priya Raman; security finds no match and costs nothing |
| Northstar Field Services | ZoomInfo returns Morgan Ellis, who opted out in the CRM: ignored. Demandbase fills the champion seat instead |
| Juniper Ridge Health (UK) | EMEA routing: Lusha, then Cognism. The IT director is only a catch-all match, suggested with a flag |
| Kestrel Biotech (Germany) | Cold email withheld: Owen Hale's next step is a call or warm intro, and Lusha's CFO suggestion arrives without an email |
| Copperline Fiber (Canada) | CASL: email withheld without consent |

Postgres: `bgi.provider_record` holds the sample provider results; `bgi.v_data_quality` and `bgi.v_sourcing_attempt` expose the panel and every waterfall attempt.

## Metrics to track (targets to confirm in a pilot)

| Metric | Target |
| --- | --- |
| Hard bounce rate on BGI contacts | Under 2% |
| Spam complaint rate | Under 0.1% |
| Fresh share of contacts | 80% verified in the last 90 days |
| Required seats filled, by segment | Up quarter over quarter |
| Provider match rate and cost per filled seat | Reviewed monthly, by provider and segment (the cockpit shows credits per filled seat for each account) |
| Seller acceptance of suggestions | Over 50% |

## Sources

- Apollo, [MCP server](https://docs.apollo.io/docs/apollo-mcp) for agent access to Apollo data; [Apollo MCP Server documentation](https://docs.apollo.io/docs/apollo-mcp-server-documentation)
- UpLead, [Apollo vs ZoomInfo 2026](https://www.uplead.com/apollo-vs-zoominfo/); GTME Pulse, [Apollo vs ZoomInfo](https://gtmepulse.com/tools/apollo-vs-zoominfo/)
- Pravin Kumar, [Enrichment waterfall order: cost versus coverage](https://www.pravinkumar.co/blog/enrichment-waterfall-order-cost-versus-coverage-2026); Prospeo, [Waterfall enrichment guide](https://prospeo.io/s/waterfall-enrichment)
- Clay, [Waterfall enrichment](https://www.clay.com/guides/waterfall-enrichment) and [Work email waterfall](https://university.clay.com/docs/work-email-waterfall)
- ZoomInfo, [GTM.AI general availability](https://www.businesswire.com/news/home/20260601055723/en/) (June 2026)
- Hunter, [Email verification best practices](https://hunter.io/email-verification-guide/email-verification-best-practices)
- Mailshake, [Cold email compliance 2026](https://mailshake.com/?p=18047); Overloop, [B2B cold email in Germany](https://overloop.com/blog/b2b-cold-email-germany-gdpr-compliance)
- Forrester, [State of Business Buying 2026](https://www.forrester.com/blogs/state-of-business-buying-2026)
