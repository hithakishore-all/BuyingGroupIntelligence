-- Buying Group Intelligence · 01 schema. Safe to re-run (IF NOT EXISTS keeps your data).
-- Run as the database owner:  cd app && npm run db:setup   (or: psql "$URL" -f postgres/01_schema.sql)
CREATE SCHEMA IF NOT EXISTS bgi;
COMMENT ON SCHEMA bgi IS 'Buying Group Intelligence: buying-group coverage inside GTM Orbit (fictional demo data)';

-- Inputs. Each row keeps the full record as jsonb so the engine reads the same shape offline and live.
-- ord keeps the source order, so a run from Postgres is identical to an offline run.
CREATE TABLE IF NOT EXISTS bgi.account (k text PRIMARY KEY, account_key text NOT NULL, ord int NOT NULL DEFAULT 0, data jsonb NOT NULL, loaded_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS bgi.contact (k text PRIMARY KEY, account_key text NOT NULL, ord int NOT NULL DEFAULT 0, data jsonb NOT NULL, loaded_at timestamptz NOT NULL DEFAULT now());
COMMENT ON TABLE bgi.contact IS 'Salesforce contacts: title, email, opt-out, do-not-call, bounce, AE-assigned role, country, last_verified, email_status';
CREATE TABLE IF NOT EXISTS bgi.provider_record (k text PRIMARY KEY, account_key text NOT NULL, ord int NOT NULL DEFAULT 0, data jsonb NOT NULL, loaded_at timestamptz NOT NULL DEFAULT now());
COMMENT ON TABLE bgi.provider_record IS 'Sample enrichment results (ZoomInfo, Demandbase, Lusha, Cognism via an orchestrator). Fictional. Used only to fill empty required seats';
CREATE TABLE IF NOT EXISTS bgi.signal  (k text PRIMARY KEY, account_key text NOT NULL, ord int NOT NULL DEFAULT 0, data jsonb NOT NULL, loaded_at timestamptz NOT NULL DEFAULT now());
COMMENT ON TABLE bgi.signal IS 'Evidence: call segments with speakers, public news, CRM events. k is the evidence ID';
CREATE TABLE IF NOT EXISTS bgi.draft   (k text PRIMARY KEY, account_key text NOT NULL, ord int NOT NULL DEFAULT 0, data jsonb NOT NULL);
COMMENT ON TABLE bgi.draft IS 'Scripted wording; every claim is validated';
CREATE TABLE IF NOT EXISTS bgi.account_focus (id bigserial PRIMARY KEY, data jsonb NOT NULL, source text, loaded_at timestamptz NOT NULL DEFAULT now());
COMMENT ON TABLE bgi.account_focus IS 'Which accounts and why now, exported from Account Focus';
CREATE TABLE IF NOT EXISTS bgi.config  (k text PRIMARY KEY, v jsonb NOT NULL);
COMMENT ON TABLE bgi.config IS 'demo_today pins the demo date; model; max_recommended';

-- Outputs. Append-only, so any past run can be replayed exactly.
CREATE TABLE IF NOT EXISTS bgi.run (
  run_id bigserial PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(),
  as_of date NOT NULL, version text NOT NULL, model text NOT NULL, payload jsonb NOT NULL);

-- Seller decisions (latest per account and per person wins), hand-offs to GTM Orbit, and the audit trail.
CREATE TABLE IF NOT EXISTS bgi.decision (
  seq bigserial PRIMARY KEY, account_key text NOT NULL, person_id text,
  decision text NOT NULL CHECK (decision IN ('accepted', 'not_now', 'reopened', 'selected', 'rejected')),
  reason text, actor text, via text, at timestamptz NOT NULL DEFAULT now(),
  CHECK ((person_id IS NULL AND decision IN ('accepted', 'not_now', 'reopened')) OR (person_id IS NOT NULL AND decision IN ('selected', 'rejected'))));
CREATE INDEX IF NOT EXISTS decision_account ON bgi.decision (account_key, at);
CREATE TABLE IF NOT EXISTS bgi.handoff (id bigserial PRIMARY KEY, account_key text NOT NULL, payload jsonb NOT NULL, at timestamptz NOT NULL DEFAULT now());
COMMENT ON TABLE bgi.handoff IS 'Selected people sent to GTM Orbit, with cited reasons';
CREATE TABLE IF NOT EXISTS bgi.audit (id bigserial PRIMARY KEY, at timestamptz NOT NULL, actor text, event text NOT NULL, level text, detail text);
CREATE INDEX IF NOT EXISTS audit_at ON bgi.audit (at DESC);
