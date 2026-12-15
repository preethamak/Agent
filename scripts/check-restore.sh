#!/usr/bin/env bash
# Exercise the synthetic registry only. Run after the browser tests are idle.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$(pg_config --bindir):$PATH"
export PGUSER="$(id -un)" PGPORT=5432 PGDATABASE=agent_test PGTZ=UTC
unset PGHOSTADDR PGSERVICE
umask 077
source_socket="$PWD/.local/registry/socket"
scratch="$(mktemp -d /tmp/agent-restore.XXXXXXXX)"
cleanup() {
  if pg_ctl -D "$scratch/data" status >/dev/null 2>&1; then
    pg_ctl -D "$scratch/data" -m fast -w stop >/dev/null || return 1
  fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT

# Digest all public tables in deterministic order, including empty tables
# and sequence positions. No raw rows, keys or dumps go to the test log.
registry_digest() {
  psql -XAtq -h "$1" -v ON_ERROR_STOP=1 <<'SQL' | sha256sum
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT format(
  'SELECT %L; SELECT encode(sha256(convert_to(to_jsonb(r)::text, ''UTF8'')), ''hex'') AS fingerprint FROM public.%I AS r ORDER BY fingerprint',
  tablename, tablename
) FROM pg_tables WHERE schemaname='public' ORDER BY tablename
\gexec
SELECT sequencename, last_value FROM pg_sequences
WHERE schemaname='public' ORDER BY sequencename;
COMMIT;
SQL
}

count="$(psql -XAt -h "$source_socket" -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM subjects')"
if [[ ! "$count" =~ ^[1-9][0-9]*$ ]]; then
  echo "Run the two-site test before checking registry recovery." >&2
  exit 1
fi
before="$(registry_digest "$source_socket")"
initdb -D "$scratch/data" --encoding=UTF8 --locale=C --auth-local=peer --auth-host=reject >/dev/null
pg_ctl -D "$scratch/data" -l "$scratch/server.log" -o "-k $scratch -c listen_addresses=''" -w start >/dev/null
createdb -h "$scratch" agent_test
pg_dump -h "$source_socket" -Fc agent_test |
  pg_restore -h "$scratch" -d agent_test --single-transaction --no-owner --no-acl
after="$(registry_digest "$scratch")"
if [[ "$before" != "$after" ]]; then
  echo "Restored records differ. Ensure no tests are writing to the source registry." >&2
  exit 1
fi
echo "Isolated restore matched all test registry tables and sequences, including $count subject mappings."
