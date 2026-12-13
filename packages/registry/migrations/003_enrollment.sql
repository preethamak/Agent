BEGIN;
ALTER TABLE installations ADD COLUMN IF NOT EXISTS label text NOT NULL DEFAULT 'Development runtime';
CREATE TABLE IF NOT EXISTS enrollment_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  installation_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL UNIQUE REFERENCES agents ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES operators ON DELETE CASCADE,
  replaces uuid REFERENCES installations ON DELETE CASCADE,
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 48),
  sites text[] NOT NULL CHECK (cardinality(sites)>0),
  public_key text,
  expires_at timestamptz NOT NULL DEFAULT now()+interval '5 minutes'
);
CREATE TABLE IF NOT EXISTS installation_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  agent_id uuid NOT NULL REFERENCES agents ON DELETE CASCADE,
  operator_id uuid REFERENCES operators ON DELETE SET NULL,
  installation_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('requested','cancelled','approved','revoked','rotated')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS installation_history ON installation_events(agent_id,id DESC);
COMMIT;
