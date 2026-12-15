#!/usr/bin/env bash
# A fresh, local-only registry for workerd and the real OIDC test processes.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$(pg_config --bindir):$PATH"
umask 077
scratch="$(mktemp -d /tmp/agent-worker.XXXXXXXX)"
cleanup(){
  if pg_ctl -D "$scratch/db" status >/dev/null 2>&1; then
    pg_ctl -D "$scratch/db" -m fast -w stop >/dev/null || return 1
  fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT
export PGHOST="$scratch" PGPORT=55437 PGUSER="$(id -un)"
unset PGHOSTADDR PGSERVICE AGENT_PILOT_HYPERDRIVE AGENT_PILOT_ORIGIN
export AGENT_TEST_SOCKET="$scratch" AGENT_TEST_WORKER=1
openssl rand -hex 32 > "$scratch/pw"
initdb -D "$scratch/db" --encoding=UTF8 --locale=C --auth-local=peer --auth-host=scram-sha-256 --pwfile="$scratch/pw" >/dev/null
pg_ctl -D "$scratch/db" -l "$scratch/postgres.log" -o "-k $scratch -p $PGPORT -c listen_addresses=127.0.0.1" -w start >/dev/null
createdb agent_test
for migration in packages/registry/migrations/*.sql; do
  psql -Xq -v ON_ERROR_STOP=1 -d agent_test -f "$migration"
done

export CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_REGISTRY="postgresql://$PGUSER:$(cat "$scratch/pw")@127.0.0.1:$PGPORT/agent_test"
node_modules/.bin/playwright test "$@"
