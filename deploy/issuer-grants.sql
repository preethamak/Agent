-- Run with psql as the migration owner, after applying all registry migrations.
-- Supply an existing dedicated login via -v issuer_role=... .
-- Use a fresh non-owner role. Grants here do not remove pre-existing privileges.
\set ON_ERROR_STOP on
BEGIN;
GRANT USAGE ON SCHEMA public TO :"issuer_role";
GRANT SELECT (id, enabled, workspace_id)
  ON public.agents TO :"issuer_role";
GRANT SELECT (id, agent_id, public_key, revoked_at, sites, visitor_version)
  ON public.installations TO :"issuer_role";
GRANT SELECT ON public.active_agent_sites TO :"issuer_role";
GRANT SELECT, INSERT (agent_id, sector), UPDATE (sector)
  ON public.subjects TO :"issuer_role";
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.issuer_records TO :"issuer_role";
COMMIT;
