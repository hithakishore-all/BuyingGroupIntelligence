# Troubleshooting

## Running locally

| Symptom | Cause | Fix |
| --- | --- | --- |
| `npm ci` fails with an engine error | Node is older than 20 | Install Node 22 (`nvm install` reads `.nvmrc`) |
| `Port 3300 is in use` | Another process (maybe an earlier run) has the port | Stop it, or `npm run offline -- --port=3301` |
| The page says "Could not load" | The server stopped, or live mode cannot reach Snowflake | Check the terminal; try `npm run offline` |
| "Accept … first" when selecting a person | The account isn't accepted yet: the gate | Click **Accept account** in step 1 |
| "GTM Orbit is not running" after **Send to Orbit** | Orbit isn't started on `ORBIT_URL` | Start GTM Orbit, or set `ORBIT_HANDOFF=off`; the hand-off is saved either way |
| `fixtures.json is out of date` in tests | Seed data or the engine changed | `npm run build` (or `make data` after editing the generator) |
| Decisions vanished after a restart | Offline mode keeps decisions in memory | Expected; live mode stores them in Snowflake. **Reset demo** clears them on purpose |
| The demo page remembers old clicks | It keeps your clicks in this browser | Click **Reset demo** |

## Snowflake

| Symptom | Cause | Fix |
| --- | --- | --- |
| `Configuration is incomplete: SNOWFLAKE_USER` on start | `.env` is missing live settings | Fill them in (SETUP_SNOWFLAKE.md, step 6) or `npm run offline` |
| `JWT token is invalid` | The public key on the user doesn't match `.keys/rsa_key.p8` | Re-copy the public key body into `06_service_user.sql` and rerun the `ALTER USER` line |
| `No run yet` | The engine hasn't run | `CALL BUYING_GROUP_INTEL.CORE.SP_BUILD_BUYING_GROUPS('scripted');` |
| `Object does not exist or not authorized` | Scripts ran out of order, or the wrong role | Rerun 01 → 07 in order; check the role in the worksheet |
| Account identifier rejected | You pasted the URL | Use `ORGNAME-ACCOUNTNAME`, without `.snowflakecomputing.com` |
| The procedure fails on a JavaScript syntax error | Your account's JavaScript runtime rejects a newer language feature | Open an issue with the error line; the fix is small. Offline mode is unaffected |
| `MODEL_FALLBACK` in the audit trail | Cortex isn't available on your account | Use `'scripted'`, or ask your admin for `SNOWFLAKE.CORTEX_USER` |
| `09_link_account_focus.sql` fails | Account Focus isn't in this account, or hasn't run | Skip it (the seed export works), or run Account Focus first |

## Salesforce

| Symptom | Cause | Fix |
| --- | --- | --- |
| `sf: command not found` | CLI not installed | Install it (SETUP_SALESFORCE.md, step 2) and open a new terminal |
| `No authorization information found` | Not signed in to that alias | `sf org login web --alias bgi` |
| Apex fails on `Industry` | The org has restricted picklist values | Remove `Industry=…` from the failing line in `salesforce/seed.apex`, or add the value |
| Apex fails on `EmailBouncedReason` | The org doesn't allow writing bounce fields | Remove the two `EmailBounced…` fields from Mark Dunn's line; the seed data still marks him bounced |
| `Unexpected rows in the export` from `npm run sync-sql` | Records without the demo marker or key | Re-run the seed; it marks only its own records |

## Slack

| Symptom | Cause | Fix |
| --- | --- | --- |
| `SLACK_BOT_TOKEN: Must start with xoxb-` | Wrong token pasted | Use the Bot User OAuth Token (SETUP_SLACK.md, step 4) |
| `Slack bot could not connect` | App-level token missing `connections:write`, or Socket Mode off | Regenerate the token with that scope; check the manifest's Socket Mode |
| `/bgi` says "dispatch_failed" | The server isn't running | Start it; Socket Mode needs the process running |
| `/bgi` isn't found | App not installed in this workspace | Install it (SETUP_SLACK.md, step 2) |
| "Only the seller who owns these accounts can make this decision" | `BGI_SELLER_SLACK_IDS` doesn't include you | Add your member ID, or leave it empty |
