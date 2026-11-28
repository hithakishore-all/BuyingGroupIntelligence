# Set up Snowflake (live mode)

About 15 minutes. You need a Snowflake account where you can use ACCOUNTADMIN (a [free trial](https://signup.snowflake.com/) works). Offline mode needs none of this.

> Honest note: the SQL and the stored procedure are generated from the same code the tests run, and the procedure body is tested against a stand-in Snowflake in this repo. The scripts have not yet been run on a live Snowflake account, so treat the first run as a check. [Troubleshooting](TROUBLESHOOTING.md#snowflake) lists the likely fixes.

## 1. Open a worksheet

In Snowsight: **Projects → Workspaces** (or **Worksheets**) → new SQL file. Set the role to **ACCOUNTADMIN**.

## 2. Create the database, warehouse and roles

Paste and run `snowflake/01_setup.sql`. It creates role `BGI_ADMIN`, warehouse `BGI_WH` (X-Small, suspends after 60 s), database `BUYING_GROUP_INTEL` and schema `CORE`.

## 3. Create tables and views, load the data, create the engine

Run, in order:

1. `snowflake/02_tables.sql`
2. `snowflake/03_views.sql`
3. `snowflake/04_seed.sql` (fictional data; loads in a few seconds)
4. `snowflake/05_engine.sql` (the `SP_BUILD_BUYING_GROUPS` procedure and a suspended weekday task)

## 4. Run the engine and check the result

Run `snowflake/07_checks.sql`. Expect 25 accounts and 57 contacts, readiness 50 for Keystone (88 on the old four roles) and 21 for Northstar (38), Keystone's seven seats with three gaps, and one `CLAIM_REMOVED` event about Renee Albright.

To add model wording: `CALL BUYING_GROUP_INTEL.CORE.SP_BUILD_BUYING_GROUPS('cortex');`. The model may add one sentence per person, which still has to cite evidence IDs or the validator removes it. If your account cannot use Cortex (trial accounts can't), the run still completes with scripted wording and logs `MODEL_FALLBACK`.

## 5. Create a key pair for the app

On your computer, in the `app` folder:

```bash
mkdir -p .keys
openssl genrsa 2048 | openssl pkcs8 -topk8 -inform PEM -out .keys/rsa_key.p8 -nocrypt
openssl rsa -in .keys/rsa_key.p8 -pubout -out .keys/rsa_key.pub
grep -v "PUBLIC KEY" .keys/rsa_key.pub | tr -d '\n' | pbcopy   # macOS: copies the key body
```

On Windows or Linux, open `.keys/rsa_key.pub` and copy the lines between `BEGIN` and `END` as one line. The private key never leaves your computer; `.keys/` is git-ignored.

## 6. Create the service user and fill in .env

1. Open `snowflake/06_service_user.sql`, replace `PASTE_PUBLIC_KEY_BODY_HERE` with what you copied, and run it as ACCOUNTADMIN. It creates role `BGI_APP` (read runs; write decisions, hand-offs and audit) and user `BGI_SVC` (`TYPE = SERVICE`, no password).
2. Find your account identifier: in Snowsight, click your name → **Connect a tool to Snowflake** → copy **Account identifier** (looks like `ORGNAME-ACCOUNTNAME`).
3. In `app/`, run `cp .env.example .env` and set:

```
SNOWFLAKE_ACCOUNT=ORGNAME-ACCOUNTNAME
SNOWFLAKE_USER=BGI_SVC
SNOWFLAKE_PRIVATE_KEY_PATH=.keys/rsa_key.p8
```

## 7. Start in live mode

```bash
cd app && npm start
```

The log says `live mode · cockpit at http://127.0.0.1:3300`. Decisions you make now land in `BGI_DECISION`; check with `SELECT * FROM BUYING_GROUP_INTEL.CORE.V_RECOMMENDED;`.

## Optional: read Account Focus directly

If Account Focus runs in the same Snowflake account, run `snowflake/09_link_account_focus.sql`. It reads today's picks and why-now from Account Focus's latest run instead of the seed export, then rebuilds the buying groups.

## Optional: run it every weekday morning

```sql
ALTER TASK BUYING_GROUP_INTEL.CORE.BGI_NIGHTLY RESUME;   -- 06:15 Pacific, after Account Focus's 06:00 run
```

The demo date stays pinned to 9 Nov 2026 until you change it:

```sql
UPDATE BUYING_GROUP_INTEL.CORE.BGI_CONFIG SET V = TO_JSON(TO_VARCHAR(CURRENT_DATE())) WHERE K = 'demo_today';
```

## Remove everything

```sql
USE ROLE ACCOUNTADMIN;
DROP DATABASE IF EXISTS BUYING_GROUP_INTEL; DROP WAREHOUSE IF EXISTS BGI_WH;
DROP USER IF EXISTS BGI_SVC; DROP ROLE IF EXISTS BGI_APP; DROP ROLE IF EXISTS BGI_ADMIN;
```
