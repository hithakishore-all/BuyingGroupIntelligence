-- Buying Group Intelligence · 04 least-privilege login for the app (optional but recommended).
-- Run as the database owner. The role reads runs and views, and writes only decisions, hand-offs and audit.
-- It is created WITHOUT a password. Set one yourself so it never sits in a file:
--   psql "<owner connection string>" -c "\password bgi_app"
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bgi_app') THEN CREATE ROLE bgi_app LOGIN; END IF;
END $$;
GRANT USAGE ON SCHEMA bgi TO bgi_app;
GRANT SELECT ON bgi.run, bgi.v_latest_run, bgi.v_account_gate, bgi.v_contact_decision, bgi.v_readiness, bgi.v_buying_group, bgi.v_recommended, bgi.v_data_quality, bgi.v_sourcing_attempt TO bgi_app;
GRANT SELECT, INSERT ON bgi.decision, bgi.audit TO bgi_app;
GRANT INSERT ON bgi.handoff TO bgi_app;
GRANT USAGE ON SEQUENCE bgi.decision_seq_seq, bgi.audit_id_seq, bgi.handoff_id_seq TO bgi_app;
