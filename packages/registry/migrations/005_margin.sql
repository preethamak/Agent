BEGIN;
-- The development bootstrap replays migrations. Preserve the later HTTPS policy.
DO $$ BEGIN
IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'development_sites'::regclass AND conname = 'site_origin') THEN
ALTER TABLE development_sites DROP CONSTRAINT IF EXISTS development_sites_sector_check;
ALTER TABLE development_sites ADD CONSTRAINT development_sites_sector_check CHECK (
  sector ~ '^127[.]0[.]0[.]([4-9]|[1-9][0-9])$'
  OR (sector = 'margin.localhost' AND callback = 'http://margin.localhost:4321/auth/agent/callback')
);
END IF;
END $$;
COMMIT;
