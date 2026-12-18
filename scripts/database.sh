#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$(pg_config --bindir):$PATH"
umask 077
root="$PWD/.local/registry"
data="$root/data"
export PGHOST="$root/socket" PGUSER="$(id -un)" PGPORT=5432
mkdir -p "$PGHOST"
if [[ ! -f "$data/PG_VERSION" ]]; then
  initdb -D "$data" --encoding=UTF8 --locale=C --auth-local=peer --auth-host=reject >/dev/null
fi
if ! pg_ctl -D "$data" status >/dev/null; then
  pg_ctl -D "$data" -l "$root/postgres.log" -o "-k $PGHOST -c listen_addresses=''" -w start
fi
for db in agent_dev agent_test; do
  if [[ "$(psql -XAt -d postgres -c "select 1 from pg_database where datname='$db'")" != 1 ]]; then
    createdb "$db"
  fi
  for migration in packages/registry/migrations/*.sql; do
    psql -X -q -v ON_ERROR_STOP=1 -d "$db" -f "$migration"
  done
done
echo "Registry ready on a local Unix socket"
