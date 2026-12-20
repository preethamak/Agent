BEGIN;
CREATE TABLE IF NOT EXISTS operator_identities (
  provider text NOT NULL CHECK(provider IN ('google','github')),
  subject text NOT NULL CHECK(length(subject) BETWEEN 1 AND 255),
  operator_id uuid NOT NULL REFERENCES operators ON DELETE CASCADE,
  PRIMARY KEY(provider,subject),
  UNIQUE(operator_id,provider)
);
CREATE TABLE IF NOT EXISTS operator_signup (
  digest text PRIMARY KEY CHECK(length(digest)=64),
  provider text NOT NULL CHECK(provider IN ('google','github')),
  subject text NOT NULL CHECK(length(subject) BETWEEN 1 AND 255),
  expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '5 minutes'
);
CREATE INDEX IF NOT EXISTS operator_signup_expiry ON operator_signup(expires_at);
COMMIT;
