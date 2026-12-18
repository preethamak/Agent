BEGIN;
-- The loopback host is the pairwise sector. Reserve it after retirement so
-- a different developer cannot inherit the original site's identifiers.
CREATE TABLE IF NOT EXISTS development_sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 48 AND name=btrim(name)),
  sector text NOT NULL UNIQUE CHECK (sector ~ '^127[.]0[.]0[.]([4-9]|[1-9][0-9])$'),
  callback text NOT NULL CHECK (length(callback)<=180 AND
    starts_with(callback,'http://'||sector||':')),
  created_by uuid NOT NULL REFERENCES operators,
  created_at timestamptz NOT NULL DEFAULT now(),
  disabled_by uuid REFERENCES operators,
  disabled_at timestamptz,
  CHECK ((disabled_by IS NULL) = (disabled_at IS NULL))
);
CREATE INDEX IF NOT EXISTS sites_by_workspace ON development_sites(workspace_id,created_at DESC);
COMMIT;
