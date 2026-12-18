#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$(pg_config --bindir):$PATH"
export PGHOST="$PWD/.local/registry/socket" PGUSER="$(id -un)" PGPORT=5432
registry_ids() {
  psql -XAt -v ON_ERROR_STOP=1 -d agent_dev -c "select id from agents order by id"
}
subject_mappings() {
  psql -XAt -v ON_ERROR_STOP=1 -d agent_test -c "select agent_id,sector,subject from subjects order by agent_id,sector"
}
before=$(registry_ids)
subjects=$(subject_mappings)
if [[ -z "$subjects" ]]; then
  echo 'Run npm run check first to populate the test registry.' >&2
  exit 1
fi
pg_ctl -D "$PWD/.local/registry/data" -l "$PWD/.local/registry/postgres.log" -m fast -w restart
[[ "$(psql -XAt -d postgres -c 'show listen_addresses')" == "" ]]
[[ "$before" == "$(registry_ids)" ]]
[[ "$subjects" == "$(subject_mappings)" ]]
echo "Registry IDs and $(wc -l <<< "$subjects") test subject mappings survived restart."
