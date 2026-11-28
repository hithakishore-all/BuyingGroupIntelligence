-- Buying Group Intelligence · 07 checks. Run after 01–06 to confirm everything is in place.
USE ROLE BGI_ADMIN;
USE WAREHOUSE BGI_WH;
USE SCHEMA BUYING_GROUP_INTEL.CORE;

-- 1. Inputs loaded (expect 25 accounts, 57 contacts, 61 signals, 3 drafts, 1 Account Focus export).
SELECT (SELECT COUNT(*) FROM BGI_ACCOUNT) AS ACCOUNTS, (SELECT COUNT(*) FROM BGI_CONTACT) AS CONTACTS,
       (SELECT COUNT(*) FROM BGI_SIGNAL) AS SIGNALS, (SELECT COUNT(*) FROM BGI_DRAFT) AS DRAFTS,
       (SELECT COUNT(*) FROM BGI_ACCOUNT_FOCUS) AS ACCOUNT_FOCUS_EXPORTS;

-- 2. Run the engine (scripted wording works on trial accounts).
CALL SP_BUILD_BUYING_GROUPS('scripted');

-- 3. Readiness. Expect Keystone 50 (was 88 on four roles) and Northstar 21 (was 38).
SELECT ACCOUNT_NAME, SEGMENT, MOTION, READINESS, READINESS_FOUR_ROLES, GAPS, GATE FROM V_READINESS
WHERE ACCOUNT_KEY IN ('GTM-0024', 'GTM-0001', 'GTM-0012') ORDER BY ACCOUNT_KEY;

-- 4. Keystone's buying group: seven seats, three gaps.
SELECT SEAT_ORDER, ROLE, STATE, PERSON_NAME, SCORE, NEXT_STEP, LOOK_FOR FROM V_BUYING_GROUP WHERE ACCOUNT_KEY = 'GTM-0024' ORDER BY SEAT_ORDER;

-- 5. The validator removed one uncited claim (about Renee Albright).
SELECT AT, EVENT, DETAIL FROM BGI_AUDIT WHERE EVENT = 'CLAIM_REMOVED' ORDER BY AT DESC LIMIT 5;

-- 6. Optional: model wording through Cortex (needs Cortex access; falls back to scripted wording on errors).
-- CALL SP_BUILD_BUYING_GROUPS('cortex');
