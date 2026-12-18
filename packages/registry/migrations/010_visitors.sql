BEGIN;
-- A fresh value on every opening keeps previously paired keys retired.
ALTER TABLE development_sites ADD COLUMN IF NOT EXISTS visitor_version uuid;
ALTER TABLE enrollment_requests ADD COLUMN IF NOT EXISTS visitor_version uuid;
ALTER TABLE installations ADD COLUMN IF NOT EXISTS visitor_version uuid;
CREATE UNIQUE INDEX IF NOT EXISTS visitor_versions ON development_sites(visitor_version)
 WHERE visitor_version IS NOT NULL;
CREATE OR REPLACE VIEW active_agent_sites AS
SELECT * FROM development_sites
WHERE disabled_at IS NULL AND
 (starts_with(callback,'http://') OR
  (verified_until > clock_timestamp() AND client_public_key IS NOT NULL));
COMMIT;
