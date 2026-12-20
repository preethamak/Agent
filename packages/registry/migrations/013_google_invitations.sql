BEGIN;
CREATE TABLE IF NOT EXISTS operator_google_invitations (
 reference text PRIMARY KEY CHECK (reference ~ '^[0-9a-f]{32}$'),
 expires_at timestamptz NOT NULL
);
REVOKE ALL ON operator_google_invitations FROM PUBLIC;
COMMIT;
