# Set up Postgres (live mode)

About 10 minutes. Live mode keeps runs, seller decisions, hand-offs and the audit trail in Postgres 14 or newer. Offline mode needs none of this.

## 1. Get a Postgres database

Pick one:

| Option | Cost | How |
| --- | --- | --- |
| **Neon** | Free tier | Sign up at [neon.tech](https://neon.tech), create a project, copy the connection string from **Connect** |
| **Supabase** | Free tier | Sign up at [supabase.com](https://supabase.com), create a project, copy the URI from **Connect → Session pooler** |
| **On your Mac** | Free | Install [Postgres.app](https://postgresapp.com) and start it; the connection string is `postgres://localhost:5432/postgres` (add your user name if it asks) |
| **Docker** | Free | `docker run -d --name bgi-pg -e POSTGRES_PASSWORD=<choose one> -p 5432:5432 postgres:16`, then use `postgres://postgres:<that password>@localhost:5432/postgres` |

You sign in and create the database yourself. Hosted databases need SSL: keep `?sslmode=require` at the end of the connection string they give you.

## 2. Open your .env

```bash
cd app && cp -n .env.example .env
```

## 3. Add the owner connection string

Paste the connection string after `BGI_ADMIN_DATABASE_URL=` in `app/.env`. This is the owner login: it creates the schema and builds runs. Paste it yourself and keep it out of chats and commits; `.env` is git-ignored. On a Mac you can paste from the clipboard without it showing on screen:

```bash
printf "BGI_ADMIN_DATABASE_URL=%s\n" "$(pbpaste)" >> .env
```

## 4. Create the tables, load the data and build the first run

```bash
npm run db:setup -- --app-role
```

It runs `postgres/01_schema.sql` (schema `bgi` and its tables, including the sample provider records), `02_views.sql` (including `v_data_quality` and `v_sourcing_attempt`), `03_seed.sql` (the fictional data) and `04_app_role.sql` (a least-privilege login, `bgi_app`), then builds a run. Expect `Run 1 written: 25 accounts, 52 recommended, 1 claim(s) removed`.

It's safe to re-run: inputs reload, and earlier runs and your decisions are kept.

## 5. Give the app its own login

The app should log in as `bgi_app`, which can read runs and write only decisions, hand-offs and audit events. It was created without a password. Set one yourself, so it never sits in a file you share:

```bash
psql "<owner connection string>" -c "\password bgi_app"
```

Then add the app's connection string to `.env`: the owner string with the user and password swapped for `bgi_app` and the password you chose.

```
DATABASE_URL=postgres://bgi_app:<password>@<host>/<database>?sslmode=require
```

No `psql`? Postgres.app and Docker include it; for Neon or Supabase, run `ALTER ROLE bgi_app PASSWORD '…';` in their SQL editor. Or, for a quick personal demo, set `DATABASE_URL` to the owner string (less safe: the app could then change anything).

## 6. Start in live mode

```bash
npm start
```

The log says `live mode · cockpit at http://127.0.0.1:3300`. Decisions you make now land in `bgi.decision`. Check with:

```bash
psql "$DATABASE_URL" -f ../postgres/05_checks.sql
```

Expect Keystone at 50 (88 on the old four roles), Northstar at 21, Keystone's seven seats with three gaps, and one `CLAIM_REMOVED` event about Renee Albright.

## Rebuild after data changes

```bash
npm run engine
```

Run this after you change data in Postgres or run the Salesforce sync. The cockpit picks up the newest run within a minute.

## Run it every weekday

On a Mac or Linux machine, add a cron line (`crontab -e`) to rebuild at 6:15 each weekday, after Account Focus's 6:00 run:

```
15 6 * * 1-5 cd /path/to/buying_group_intelligence/app && /usr/local/bin/npm run engine >> /tmp/bgi-engine.log 2>&1
```

The demo date stays pinned to 9 Nov 2026 until you change it:

```sql
UPDATE bgi.config SET v = to_jsonb(current_date::text) WHERE k = 'demo_today';
```

## Remove everything

```sql
DROP SCHEMA IF EXISTS bgi CASCADE;
DROP OWNED BY bgi_app; DROP ROLE IF EXISTS bgi_app;
```
