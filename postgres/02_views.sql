-- Buying Group Intelligence · 02 views for analysts, dashboards and other agents (for example GTM Orbit, or Claude via MCP).
-- v_buying_group is the governed view agents read: one row per seat, and every fact carries its date (as_of),
-- its sources and its evidence IDs.
CREATE OR REPLACE VIEW bgi.v_latest_run AS
SELECT run_id, as_of, version, model, payload FROM bgi.run ORDER BY run_id DESC LIMIT 1;

-- Latest seller decision per account, and per person.
CREATE OR REPLACE VIEW bgi.v_account_gate AS
SELECT DISTINCT ON (account_key) account_key, decision, reason, actor, via, at
FROM bgi.decision WHERE person_id IS NULL ORDER BY account_key, at DESC, seq DESC;

CREATE OR REPLACE VIEW bgi.v_contact_decision AS
SELECT DISTINCT ON (account_key, person_id) account_key, person_id, decision, reason, actor, via, at
FROM bgi.decision WHERE person_id IS NOT NULL ORDER BY account_key, person_id, at DESC, seq DESC;

-- WHETHER: readiness per account, on the segment template and on the old four fixed roles.
CREATE OR REPLACE VIEW bgi.v_readiness AS
SELECT r.as_of, a->'account'->>'key' AS account_key, a->'account'->>'name' AS account_name,
       a->'segment'->>'label' AS segment, a->'account'->>'motion' AS motion,
       (a->'whether'->>'template')::int AS readiness, (a->'whether'->>'legacy_four_roles')::int AS readiness_four_roles,
       (a->'whether'->>'seats_required')::int AS seats_required, (a->'whether'->>'seats_engaged')::int AS seats_engaged,
       (a->'whether'->>'gaps')::int AS gaps, a->'whether'->'verdict'->>'text' AS verdict,
       (a->'where'->>'rank')::int AS account_focus_rank, g.decision AS gate
FROM bgi.v_latest_run r
CROSS JOIN LATERAL jsonb_array_elements(r.payload->'accounts') a
LEFT JOIN bgi.v_account_gate g ON g.account_key = a->'account'->>'key';

-- The governed view: every seat, with the person (or the gap), the evidence and the sources.
CREATE OR REPLACE VIEW bgi.v_buying_group AS
SELECT r.as_of, a->'account'->>'key' AS account_key, a->'account'->>'name' AS account_name, a->'segment'->>'label' AS segment,
       (s->>'order')::int AS seat_order, s->>'role' AS role, (s->>'required')::boolean AS required, s->>'state' AS state,
       s->>'person' AS person_id, p->>'name' AS person_name, p->>'title' AS title, (p->>'score')::int AS score,
       (p->>'role_confidence')::numeric AS role_confidence, p->>'role_basis' AS role_basis,
       COALESCE(s->>'path', '') AS next_step, s->>'look_for' AS look_for,
       p->>'why' AS why, p->'evidence' AS evidence, p->'sources' AS sources, p->>'identity' AS identity
FROM bgi.v_latest_run r
CROSS JOIN LATERAL jsonb_array_elements(r.payload->'accounts') a
CROSS JOIN LATERAL jsonb_array_elements(a->'slate') s
LEFT JOIN LATERAL (SELECT x AS p FROM jsonb_array_elements(a->'people') x WHERE x->>'id' = s->>'person') pp ON true;

-- WHO: up to four recommended people per accepted account, with the seller's decision.
CREATE OR REPLACE VIEW bgi.v_recommended AS
SELECT r.as_of, a->'account'->>'key' AS account_key, a->'account'->>'name' AS account_name,
       (w->>'rank')::int AS rank, w->>'person' AS person_id, w->>'role' AS role, w->>'state' AS state,
       w->>'path' AS next_step, d.decision, d.reason
FROM bgi.v_latest_run r
CROSS JOIN LATERAL jsonb_array_elements(r.payload->'accounts') a
CROSS JOIN LATERAL jsonb_array_elements(a->'who') w
JOIN bgi.v_account_gate g ON g.account_key = a->'account'->>'key' AND g.decision = 'accepted'
LEFT JOIN bgi.v_contact_decision d ON d.account_key = a->'account'->>'key' AND d.person_id = w->>'person';

-- Pilot numbers: how often sellers keep the recommendation, and why they don't.
CREATE OR REPLACE VIEW bgi.v_decision_summary AS
SELECT at::date AS day,
       count(*) FILTER (WHERE person_id IS NULL AND decision = 'accepted') AS accounts_accepted,
       count(*) FILTER (WHERE person_id IS NOT NULL AND decision = 'selected') AS people_selected,
       count(*) FILTER (WHERE person_id IS NOT NULL AND decision = 'rejected') AS people_rejected,
       array_remove(array_agg(DISTINCT reason), NULL) AS reasons_seen
FROM bgi.decision GROUP BY 1;

-- Data quality per account: freshness of CRM contacts and what blocks them (docs/SOURCING.md).
CREATE OR REPLACE VIEW bgi.v_data_quality AS
SELECT r.as_of, a->'account'->>'key' AS account_key, a->'account'->>'name' AS account_name,
       (a->'quality'->>'contacts')::int AS contacts, (a->'quality'->>'fresh')::int AS fresh,
       (a->'quality'->>'aging')::int AS aging, (a->'quality'->>'stale')::int AS stale,
       (a->'quality'->>'blocked')::int AS blocked, (a->'quality'->>'risky_email')::int AS risky_email,
       (a->'quality'->>'fresh_share')::int AS fresh_share_pct
FROM bgi.v_latest_run r
CROSS JOIN LATERAL jsonb_array_elements(r.payload->'accounts') a;

-- Provider waterfall: one row per attempt for each empty required seat, with credits used.
CREATE OR REPLACE VIEW bgi.v_sourcing_attempt AS
SELECT r.as_of, a->'account'->>'key' AS account_key, a->'sourcing'->>'region' AS region,
       q->>'role' AS seat_role, (t.n)::int AS step, t.x->>'label' AS provider, t.x->>'result' AS result,
       (t.x->>'credits')::int AS credits, q->>'outcome' AS seat_outcome
FROM bgi.v_latest_run r
CROSS JOIN LATERAL jsonb_array_elements(r.payload->'accounts') a
CROSS JOIN LATERAL jsonb_array_elements(a->'sourcing'->'requests') q
CROSS JOIN LATERAL jsonb_array_elements(q->'attempts') WITH ORDINALITY AS t(x, n);
