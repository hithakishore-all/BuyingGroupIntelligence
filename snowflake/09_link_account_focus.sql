-- Buying Group Intelligence · 09 link to Account Focus (optional).
-- If Account Focus runs in the same Snowflake account, read today's picks and why-now from its latest run
-- instead of the seed export. Run after Account Focus's SP_SCORE_ALL, then rebuild the buying groups.
USE ROLE ACCOUNTADMIN;
GRANT USAGE ON DATABASE ACCOUNT_FOCUS TO ROLE BGI_ADMIN;
GRANT USAGE ON SCHEMA ACCOUNT_FOCUS.CORE TO ROLE BGI_ADMIN;
GRANT SELECT ON TABLE ACCOUNT_FOCUS.CORE.AF_RUN TO ROLE BGI_ADMIN;

USE ROLE BGI_ADMIN;
USE WAREHOUSE BGI_WH;
USE SCHEMA BUYING_GROUP_INTEL.CORE;

INSERT INTO BGI_ACCOUNT_FOCUS (DATA, SOURCE)
SELECT OBJECT_CONSTRUCT('as_of', ANY_VALUE(r.AS_OF)::STRING, 'version', ANY_VALUE(r.VERSION), 'picks', ANY_VALUE(r.PAYLOAD:brief:picks),
         'accounts', OBJECT_AGG(f.key, OBJECT_CONSTRUCT('rank', f.value:rank, 'slot', f.value:slot, 'scores', f.value:scores,
           'action', OBJECT_CONSTRUCT('kind', f.value:action:kind, 'title', f.value:action:title),
           'why', f.value:why:text, 'refs', f.value:why:refs))),
       'ACCOUNT_FOCUS.CORE.AF_RUN'
FROM (SELECT * FROM ACCOUNT_FOCUS.CORE.AF_RUN ORDER BY RUN_ID DESC LIMIT 1) r, LATERAL FLATTEN(INPUT => r.PAYLOAD:accounts) f;

CALL SP_BUILD_BUYING_GROUPS('scripted');
