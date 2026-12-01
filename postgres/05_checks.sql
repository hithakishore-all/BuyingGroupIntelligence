-- Buying Group Intelligence · 05 checks. Run after npm run db:setup (which loads the data and builds a run).
-- 1. Inputs loaded (expect 25 accounts, 57 contacts, 61 signals, 3 drafts, 17 sample provider records, 1 Account Focus export) and one run.
SELECT (SELECT count(*) FROM bgi.account) AS accounts, (SELECT count(*) FROM bgi.contact) AS contacts,
       (SELECT count(*) FROM bgi.signal) AS signals, (SELECT count(*) FROM bgi.draft) AS drafts, (SELECT count(*) FROM bgi.provider_record) AS provider_records,
       (SELECT count(*) FROM bgi.account_focus) AS account_focus_exports, (SELECT count(*) FROM bgi.run) AS runs;

-- 2. Readiness. Expect Keystone 50 (was 88 on four roles), Northstar 21 (was 38), Meridian 21 (was 63).
SELECT account_name, segment, motion, readiness, readiness_four_roles, gaps, gate FROM bgi.v_readiness
WHERE account_key IN ('GTM-0024', 'GTM-0001', 'GTM-0012') ORDER BY account_key;

-- 3. Keystone's buying group: seven seats, three gaps.
SELECT seat_order, role, state, person_name, score, next_step, look_for FROM bgi.v_buying_group WHERE account_key = 'GTM-0024' ORDER BY seat_order;

-- 4. The validator removed one uncited claim (about Renee Albright).
SELECT at, event, detail FROM bgi.audit WHERE event = 'CLAIM_REMOVED' ORDER BY at DESC LIMIT 5;

-- Data quality per account. Expect Keystone 80% fresh, 1 stale (Renee Albright), 1 blocked (Service Desk).
SELECT account_name, contacts, fresh, aging, stale, blocked, risky_email, fresh_share_pct FROM bgi.v_data_quality
WHERE account_key IN ('GTM-0024', 'GTM-0001', 'GTM-0010') ORDER BY account_key;

-- Provider waterfall for Keystone's empty seats. Expect ZoomInfo first; procurement: catch-all, then Demandbase verifies.
SELECT seat_role, step, provider, result, credits, seat_outcome FROM bgi.v_sourcing_attempt WHERE account_key = 'GTM-0024' ORDER BY seat_role, step;
