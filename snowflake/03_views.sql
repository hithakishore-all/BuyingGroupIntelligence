-- Buying Group Intelligence · 03 views for analysts, dashboards and other agents (for example GTM Orbit via MCP).
-- V_BUYING_GROUP is the governed view agents read: one row per seat, and every fact carries its source,
-- its date (AS_OF) and its evidence IDs.
USE ROLE BGI_ADMIN;
USE WAREHOUSE BGI_WH;
USE SCHEMA BUYING_GROUP_INTEL.CORE;

CREATE OR REPLACE VIEW V_LATEST_RUN AS
SELECT RUN_ID, AS_OF, VERSION, MODEL, PAYLOAD FROM BGI_RUN QUALIFY ROW_NUMBER() OVER (ORDER BY RUN_ID DESC) = 1;

-- Latest seller decision per account.
CREATE OR REPLACE VIEW V_ACCOUNT_GATE AS
SELECT ACCOUNT_KEY, DECISION, REASON, ACTOR, VIA, AT FROM BGI_DECISION WHERE PERSON_ID IS NULL
QUALIFY ROW_NUMBER() OVER (PARTITION BY ACCOUNT_KEY ORDER BY AT DESC, SEQ DESC) = 1;

-- Latest seller decision per person.
CREATE OR REPLACE VIEW V_CONTACT_DECISION AS
SELECT ACCOUNT_KEY, PERSON_ID, DECISION, REASON, ACTOR, VIA, AT FROM BGI_DECISION WHERE PERSON_ID IS NOT NULL
QUALIFY ROW_NUMBER() OVER (PARTITION BY ACCOUNT_KEY, PERSON_ID ORDER BY AT DESC, SEQ DESC) = 1;

-- WHETHER: readiness per account, on the segment template and on the old four fixed roles.
CREATE OR REPLACE VIEW V_READINESS AS
WITH acc AS (
  SELECT r.AS_OF, a.value AS A FROM V_LATEST_RUN r, LATERAL FLATTEN(INPUT => r.PAYLOAD:accounts) a)
SELECT acc.AS_OF, A:account:key::STRING AS ACCOUNT_KEY, A:account:name::STRING AS ACCOUNT_NAME,
       A:segment:label::STRING AS SEGMENT, A:account:motion::STRING AS MOTION,
       A:whether:template::NUMBER AS READINESS, A:whether:legacy_four_roles::NUMBER AS READINESS_FOUR_ROLES,
       A:whether:seats_required::NUMBER AS SEATS_REQUIRED, A:whether:seats_engaged::NUMBER AS SEATS_ENGAGED,
       A:whether:gaps::NUMBER AS GAPS, A:whether:verdict:text::STRING AS VERDICT,
       A:where:rank::NUMBER AS ACCOUNT_FOCUS_RANK, g.DECISION AS GATE
FROM acc LEFT JOIN V_ACCOUNT_GATE g ON g.ACCOUNT_KEY = acc.A:account:key::STRING;

-- The governed view: every seat, with the person (or the gap), the evidence and the sources.
CREATE OR REPLACE VIEW V_BUYING_GROUP AS
WITH seats AS (
  SELECT r.AS_OF, a.value:account:key::STRING AS ACCOUNT_KEY, a.value:account:name::STRING AS ACCOUNT_NAME,
         a.value:segment:label::STRING AS SEGMENT, s.value AS S
  FROM V_LATEST_RUN r, LATERAL FLATTEN(INPUT => r.PAYLOAD:accounts) a, LATERAL FLATTEN(INPUT => a.value:slate) s),
people AS (
  SELECT a.value:account:key::STRING AS ACCOUNT_KEY, p.value AS P
  FROM V_LATEST_RUN r, LATERAL FLATTEN(INPUT => r.PAYLOAD:accounts) a, LATERAL FLATTEN(INPUT => a.value:people) p)
SELECT seats.AS_OF, seats.ACCOUNT_KEY, seats.ACCOUNT_NAME, seats.SEGMENT, S:order::NUMBER AS SEAT_ORDER, S:role::STRING AS ROLE,
       S:required::BOOLEAN AS REQUIRED, S:state::STRING AS STATE, S:person::STRING AS PERSON_ID,
       P:name::STRING AS PERSON_NAME, P:title::STRING AS TITLE, P:score::NUMBER AS SCORE,
       P:role_confidence::FLOAT AS ROLE_CONFIDENCE, P:role_basis::STRING AS ROLE_BASIS,
       COALESCE(S:path::STRING, '') AS NEXT_STEP, S:look_for::STRING AS LOOK_FOR,
       P:why::STRING AS WHY, P:evidence AS EVIDENCE, P:sources AS SOURCES, P:identity::STRING AS IDENTITY
FROM seats LEFT JOIN people ON people.ACCOUNT_KEY = seats.ACCOUNT_KEY AND people.P:id::STRING = seats.S:person::STRING;

-- WHO: up to four recommended people per accepted account, with the seller's decision.
CREATE OR REPLACE VIEW V_RECOMMENDED AS
WITH who AS (
  SELECT r.AS_OF, a.value:account:key::STRING AS ACCOUNT_KEY, a.value:account:name::STRING AS ACCOUNT_NAME, w.value AS W
  FROM V_LATEST_RUN r, LATERAL FLATTEN(INPUT => r.PAYLOAD:accounts) a, LATERAL FLATTEN(INPUT => a.value:who) w)
SELECT who.AS_OF, who.ACCOUNT_KEY, who.ACCOUNT_NAME, W:rank::NUMBER AS RANK, W:person::STRING AS PERSON_ID, W:role::STRING AS ROLE,
       W:state::STRING AS STATE, W:path::STRING AS NEXT_STEP, d.DECISION, d.REASON
FROM who
JOIN V_ACCOUNT_GATE g ON g.ACCOUNT_KEY = who.ACCOUNT_KEY AND g.DECISION = 'accepted'
LEFT JOIN V_CONTACT_DECISION d ON d.ACCOUNT_KEY = who.ACCOUNT_KEY AND d.PERSON_ID = who.W:person::STRING;

-- Pilot numbers: how often sellers keep the recommendation, and why they don't.
CREATE OR REPLACE VIEW V_DECISION_SUMMARY AS
SELECT DATE_TRUNC('day', AT)::DATE AS DAY,
       COUNT_IF(PERSON_ID IS NULL AND DECISION = 'accepted') AS ACCOUNTS_ACCEPTED,
       COUNT_IF(PERSON_ID IS NOT NULL AND DECISION = 'selected') AS PEOPLE_SELECTED,
       COUNT_IF(PERSON_ID IS NOT NULL AND DECISION = 'rejected') AS PEOPLE_REJECTED,
       ARRAY_AGG(DISTINCT REASON) AS REASONS_SEEN
FROM BGI_DECISION GROUP BY 1;
