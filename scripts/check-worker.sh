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
unset PGHOSTADDR PGSERVICE AGENT_PILOT_HYPERDRIVE AGENT_PILOT_ORIGIN AGENT_PILOT_ISSUER
export AGENT_TEST_ISSUER_WORKER=1
export AGENT_TEST_SOCKET="$scratch" AGENT_TEST_WORKER=1
openssl rand -hex 32 > "$scratch/pw"
initdb -D "$scratch/db" --encoding=UTF8 --locale=C --auth-local=peer --auth-host=scram-sha-256 --pwfile="$scratch/pw" >/dev/null
pg_tls=""
if [[ "${AGENT_TEST_HTTPS:-}" = 1 ]]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 1 \
    -keyout "$scratch/tls.key" -out "$scratch/tls.crt" -subj /CN=localhost \
    -addext "subjectAltName=DNS:localhost,DNS:partner.example.org,DNS:id.pilot.example,IP:127.0.0.1" 2>/dev/null
  pg_tls="-c ssl=on -c ssl_cert_file=$scratch/tls.crt -c ssl_key_file=$scratch/tls.key"
fi
pg_ctl -D "$scratch/db" -l "$scratch/postgres.log" -o "-k $scratch -p $PGPORT -c listen_addresses=127.0.0.1 $pg_tls" -w start >/dev/null
createdb agent_test
for migration in packages/registry/migrations/*.sql; do
  psql -Xq -v ON_ERROR_STOP=1 -d agent_test -f "$migration"
done

if [[ "${AGENT_TEST_NODE_ISSUER:-}" = 1 ]]; then
  # Exercise the same restricted login used by the deployed issuer.
  openssl rand -hex 32 > "$scratch/issuer-pw"
  psql -Xq -v ON_ERROR_STOP=1 -d agent_test <<'SQL'
\set password `cat "$AGENT_TEST_SOCKET/issuer-pw"`
CREATE ROLE pilot_issuer LOGIN PASSWORD :'password';
SQL
  psql -Xq -v issuer_role=pilot_issuer -d agent_test -f deploy/issuer-grants.sql
  psql -Xq -v ON_ERROR_STOP=1 -d agent_test <<'SQL'
DO $$
BEGIN
  IF has_table_privilege('pilot_issuer','agents','UPDATE')
     OR has_table_privilege('pilot_issuer','installations','INSERT')
     OR has_table_privilege('pilot_issuer','development_sites','SELECT')
     OR has_any_column_privilege('pilot_issuer','operator_passkeys','SELECT,INSERT,UPDATE')
     OR has_table_privilege('pilot_issuer','operator_passkeys','DELETE')
     OR has_any_column_privilege('pilot_issuer','operator_key_changes','SELECT,INSERT,UPDATE')
     OR has_table_privilege('pilot_issuer','operator_key_changes','DELETE')
     OR has_any_column_privilege('pilot_issuer','operator_sessions','SELECT,INSERT,UPDATE')
     OR has_table_privilege('pilot_issuer','operator_sessions','DELETE')
     OR has_column_privilege('pilot_issuer','subjects','subject','UPDATE')
     OR NOT has_table_privilege('pilot_issuer','issuer_records','INSERT')
  THEN RAISE EXCEPTION 'Invalid issuer access'; END IF;
END $$;
SQL
fi
export CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_REGISTRY="postgresql://$PGUSER:$(cat "$scratch/pw")@127.0.0.1:$PGPORT/agent_test"
if [[ "${AGENT_TEST_HTTPS:-}" = 1 ]]; then
  export NODE_EXTRA_CA_CERTS="$scratch/tls.crt"
  AGENT_TEST_TLS_PIN="$(openssl x509 -in "$scratch/tls.crt" -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | openssl base64 -A)"
  export AGENT_TEST_TLS_PIN
  if [[ "${AGENT_WEBSITE_SDK:-}" = java ]]; then
    # Trust just this disposable public certificate, only in the test JVM.
    keytool -importcert -noprompt -alias local-pilot -storetype PKCS12 \
      -file "$scratch/tls.crt" -keystore "$scratch/test-trust.p12" -storepass changeit
  fi
fi
if [[ "${AGENT_TEST_NODE_ISSUER:-}" = 1 && "${AGENT_WEBSITE_SDK:-node}" = node && -z "${AGENT_MCP_HOST:-}" ]]; then
  node tests/node-pilot-smoke.mjs
fi
node_modules/.bin/playwright test "$@"
