# Set up Salesforce (optional)

Salesforce is the system of record in the story, but the app runs without it: the same fictional records already sit in the seed data. Do this when you want the accounts and contacts to exist in a real org and the IDs to match it. About 10 minutes.

## 1. Get a Developer Edition org

Sign up at [developer.salesforce.com/signup](https://developer.salesforce.com/signup). It is free and separate from any work org.

## 2. Install the Salesforce CLI and sign in

Install from [developer.salesforce.com/tools/salesforcecli](https://developer.salesforce.com/tools/salesforcecli), then:

```bash
sf org login web --alias bgi
```

A browser window opens; you sign in to the Developer Edition org yourself.

## 3. Load the fictional records

From the repo root:

```bash
sf apex run --file salesforce/seed.apex --target-org bgi
```

This creates 25 accounts and 57 contacts, all on accounts marked **Site = Buying Group Intelligence demo**. It is safe to re-run: it deletes only records with that marker first. Each contact's Description holds its demo key, the AE-assigned buying role and the last engagement date (`bgi_key=…; bgi_role=champion; last_engaged=2026-11-04`). One contact has opted out of email, one has a bounced email (`EmailBouncedReason`), and one is a shared inbox.

If the Account Focus or GTM Orbit seed is in the same org, some account names appear twice. They don't interfere: each project deletes only its own records.

## 4. Sync the real record IDs into Postgres

```bash
scripts/export-salesforce.sh bgi        # writes salesforce/exports/ (git-ignored)
cd app && npm run sync-sql              # writes postgres/06_sync_salesforce.sql (git-ignored)
psql "$BGI_ADMIN_DATABASE_URL" -f ../postgres/06_sync_salesforce.sql
npm run engine                          # rebuild the buying groups
```

The sync stores each account's and contact's Salesforce ID. Without an org, `postgres/06_sync_salesforce.sample.sql` does the same with stand-in IDs.

## Why anonymous Apex and not the import wizard?

It loads accounts and contacts in one step with the right links between them, uses standard fields only (no custom objects to deploy), avoids field-level security surprises, and is repeatable.
