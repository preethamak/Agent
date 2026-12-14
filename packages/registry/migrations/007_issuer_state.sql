BEGIN;

-- The issuer seals all payloads. Identifiers and secondary lookup keys are
-- purpose-specific digests, never bearer values or browser cookie contents.
CREATE TABLE IF NOT EXISTS issuer_records (
  record_id bytea PRIMARY KEY CHECK (octet_length(record_id) = 32),
  model text NOT NULL,
  sealed bytea NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  session_uid bytea,
  user_code bytea,
  grant_ref bytea REFERENCES issuer_records(record_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS issuer_expiry ON issuer_records (expires_at);
CREATE INDEX IF NOT EXISTS issuer_grants ON issuer_records (grant_ref)
  WHERE grant_ref IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS issuer_sessions ON issuer_records (session_uid)
  WHERE session_uid IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS issuer_user_codes ON issuer_records (model, user_code)
  WHERE user_code IS NOT NULL;
COMMIT;
