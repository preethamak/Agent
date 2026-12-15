BEGIN;
-- Unverified claims must never reserve a host across workspaces.
ALTER TABLE development_sites
  ADD COLUMN IF NOT EXISTS dns_token uuid,
  ADD COLUMN IF NOT EXISTS challenge_until timestamptz,
  ADD COLUMN IF NOT EXISTS dns_checked_at timestamptz,
  ADD COLUMN IF NOT EXISTS verified_until timestamptz,
  ADD COLUMN IF NOT EXISTS verified_by uuid REFERENCES operators,
  DROP CONSTRAINT IF EXISTS development_sites_sector_key,
  DROP CONSTRAINT IF EXISTS development_sites_sector_check,
  DROP CONSTRAINT IF EXISTS development_sites_check,
  DROP CONSTRAINT IF EXISTS site_origin,
  DROP CONSTRAINT IF EXISTS site_verification;

ALTER TABLE development_sites ADD CONSTRAINT site_origin CHECK (
  length(callback) <= 180 AND (
    (sector ~ '^127[.]0[.]0[.]([4-9]|[1-9][0-9])$' AND starts_with(callback,'http://'||sector||':'))
    OR (sector='margin.localhost' AND callback='http://margin.localhost:4321/auth/agent/callback')
    OR (sector ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?[.])+[a-z]{2,63}$'
        AND callback='https://'||sector||'/auth/agent/callback')
  )
), ADD CONSTRAINT site_verification CHECK (
  (dns_token IS NULL) = (challenge_until IS NULL)
  AND (verified_until IS NULL) = (verified_by IS NULL)
  AND CASE WHEN starts_with(callback,'https://')
    THEN (dns_token IS NOT NULL OR verified_until IS NOT NULL)
      AND (client_public_key IS NULL OR verified_until IS NOT NULL)
    ELSE dns_token IS NULL AND verified_until IS NULL END
);
CREATE UNIQUE INDEX IF NOT EXISTS site_claims ON development_sites(workspace_id,sector)
  WHERE disabled_at IS NULL;
-- A verified sector stays reserved even when disabled or overdue for renewal.
CREATE UNIQUE INDEX IF NOT EXISTS site_reservations ON development_sites(sector)
  WHERE starts_with(callback,'http://') OR verified_until IS NOT NULL;

CREATE OR REPLACE VIEW active_agent_sites AS
SELECT * FROM development_sites
WHERE disabled_at IS NULL AND
 (starts_with(callback,'http://') OR
   (verified_until > clock_timestamp() AND client_public_key IS NOT NULL));
COMMIT;
