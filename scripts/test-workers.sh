#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Rebuild without any account configuration. Use throwaway database clusters.
unset AGENT_TEST_NODE_ISSUER AGENT_PILOT_ORIGIN AGENT_PILOT_ISSUER AGENT_PILOT_HYPERDRIVE AGENT_TEST_HTTPS AGENT_TEST_TLS_PIN
npm run build:workers
bash scripts/check-worker.sh
AGENT_TEST_HTTPS=1 bash scripts/check-worker.sh tests/provider.spec.mjs tests/partner.spec.mjs
