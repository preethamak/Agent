BEGIN;
CREATE TABLE IF NOT EXISTS workspaces (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 browser_hash text NOT NULL UNIQUE CHECK(length(browser_hash)=64),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS agents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 64 AND name=btrim(name)),
 enabled boolean NOT NULL DEFAULT true,
 version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS unique_agent_name ON agents(workspace_id,lower(name));
CREATE TABLE IF NOT EXISTS installations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 agent_id uuid NOT NULL REFERENCES agents ON DELETE CASCADE,
 public_key text NOT NULL UNIQUE,
 sites text[] NOT NULL,
 revoked_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS installations_by_agent ON installations(agent_id);
CREATE TABLE IF NOT EXISTS subjects (
 agent_id uuid NOT NULL REFERENCES agents ON DELETE CASCADE,
 sector text NOT NULL CHECK(length(sector)>0),
 subject uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
 PRIMARY KEY(agent_id,sector)
);
CREATE TABLE IF NOT EXISTS agent_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 agent_id uuid NOT NULL REFERENCES agents ON DELETE CASCADE,
 action text NOT NULL CHECK(action IN ('created','renamed','suspended','resumed','enrolled','revoked')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_by_agent ON agent_events(agent_id,id DESC);
COMMIT;