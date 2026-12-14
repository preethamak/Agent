BEGIN;
-- Only the public P-256 key is stored here. Keep it reserved after retirement.
ALTER TABLE development_sites
  ADD COLUMN IF NOT EXISTS client_public_key text,
  ADD COLUMN IF NOT EXISTS bound_by uuid REFERENCES operators,
  ADD COLUMN IF NOT EXISTS bound_at timestamptz;
ALTER TABLE development_sites DROP CONSTRAINT IF EXISTS development_site_binding;
ALTER TABLE development_sites ADD CONSTRAINT development_site_binding CHECK (
  (client_public_key IS NULL AND bound_by IS NULL AND bound_at IS NULL)
  OR (client_public_key IS NOT NULL AND length(client_public_key)=122
    AND bound_by IS NOT NULL AND bound_at IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS development_client_keys ON development_sites(client_public_key)
  WHERE client_public_key IS NOT NULL;
COMMIT;
