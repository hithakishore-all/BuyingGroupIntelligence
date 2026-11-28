# Troubleshooting

## Running locally

| Symptom | Cause | Fix |
| --- | --- | --- |
| `npm ci` fails with an engine error | Node is older than 20 | Install Node 22 (`nvm install` reads `.nvmrc`) |
| `Port 3300 is in use` | Another process (maybe an earlier run) has the port | Stop it, or `npm run offline -- --port=3301` |
| The page says "Could not load" | The server stopped, or live mode cannot reach Postgres | Check the terminal; try `npm run offline` |
| "Accept … first" when selecting a person | The account isn't accepted yet: the gate | Click **Accept account** in step 1 |
| "GTM Orbit is not running" after **Send to Orbit** | Orbit isn't started on `ORBIT_URL` | Start GTM Orbit, or set `ORBIT_HANDOFF=off`; the hand-off is saved either way |
| `fixtures.json is out of date` in tests | Seed data or the engine changed | `npm run build` (or `make data` after editing the generator) |
| Decisions vanished after a restart | Offline mode keeps decisions in memory | Expected; live mode stores them in Postgres. **Reset demo** clears them on purpose |
| The demo page remembers old clicks | It keeps your clicks in this browser | Click **Reset demo** |

## Postgres

| Symptom | Cause | Fix |
| --- | --- | --- |
| The log says "Offline because DATABASE_URL is empty" | Only the owner login is in `.env` | Add the app login as `DATABASE_URL` (SETUP_POSTGRES.md, step 5) |
| `DATABASE_URL: Must start with postgres://` | Something else was pasted | Copy the connection string (URI) from your provider again |
| `No run yet` | The engine hasn't run | `npm run engine` (or `npm run db:setup` on a new database) |
| `relation "bgi.run" does not exist` | Setup hasn't run on this database | `npm run db:setup -- --app-role` |
| `password authentication failed for user "bgi_app"` | Its password isn't set, or differs from `.env` | `psql "<owner string>" -c "\password bgi_app"` and update `DATABASE_URL` |
| `permission denied for table …` when starting | The app login lacks a grant, or setup ran before the app role existed | Rerun `npm run db:setup -- --app-role` |
| `self-signed certificate` or `SSL required` | Hosted databases need SSL settings | Keep `?sslmode=require` from your provider's string; for a local database, remove it |
| `connect ECONNREFUSED 127.0.0.1:5432` | Local Postgres isn't running | Start Postgres.app or `docker start bgi-pg` |
| A change in the data doesn't show | The cockpit shows the newest run | `npm run engine`; the cockpit refreshes within a minute |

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
