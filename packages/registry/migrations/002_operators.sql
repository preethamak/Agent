BEGIN;

-- Only historical development workspaces and the protocol fixture have a browser hash.
-- Transfer a legacy record once, on explicit operator enrollment, then clear it.
ALTER TABLE workspaces ALTER COLUMN browser_hash DROP NOT NULL;
CREATE TABLE IF NOT EXISTS operators (
  id uuid PRIMARY KEY,
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 48),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS operator_passkeys (
  credential_id text PRIMARY KEY,
  operator_id uuid NOT NULL REFERENCES operators ON DELETE CASCADE,
  public_key bytea NOT NULL,
  sign_count bigint NOT NULL CHECK (sign_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workspace_members (
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  operator_id uuid NOT NULL REFERENCES operators ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','editor')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, operator_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_owner ON workspace_members(workspace_id) WHERE role = 'owner';
CREATE UNIQUE INDEX IF NOT EXISTS one_home ON workspace_members(operator_id) WHERE role = 'owner';

CREATE TABLE IF NOT EXISTS operator_sessions (
  digest text PRIMARY KEY CHECK (length(digest) = 64),
  operator_id uuid NOT NULL,
  workspace_id uuid NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '12 hours',
  FOREIGN KEY (workspace_id, operator_id) REFERENCES workspace_members ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS operator_challenges (
  digest text PRIMARY KEY CHECK (length(digest) = 64),
  challenge text NOT NULL UNIQUE,
  new_operator uuid,
  display_name text,
  legacy_hash text,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '3 minutes',
  CHECK ((new_operator IS NULL) = (display_name IS NULL))
);
CREATE INDEX IF NOT EXISTS challenge_expiry ON operator_challenges(expires_at);
CREATE INDEX IF NOT EXISTS session_expiry ON operator_sessions(expires_at);
ALTER TABLE agent_events ADD COLUMN IF NOT EXISTS operator_id uuid REFERENCES operators ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS membership_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES operators,
  member_id uuid NOT NULL REFERENCES operators,
  action text NOT NULL CHECK (action IN ('created','added','removed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
