BEGIN;
ALTER TABLE installation_events ADD COLUMN IF NOT EXISTS removed_site text;
ALTER TABLE installation_events DROP CONSTRAINT IF EXISTS installation_events_action_check;
ALTER TABLE installation_events ADD CONSTRAINT installation_events_action_check CHECK (
  (action IN ('requested','cancelled','approved','revoked','rotated') AND removed_site IS NULL)
  OR (action='site_removed' AND removed_site IS NOT NULL AND length(removed_site)>0)
);
COMMIT;
