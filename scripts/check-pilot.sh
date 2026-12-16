#!/usr/bin/env bash
# Exercise real deployment configuration without a cloud account or upload.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -z "${AGENT_PILOT_ORIGIN+x}${AGENT_PILOT_ISSUER+x}${AGENT_PILOT_HYPERDRIVE+x}" ]]; then
  export AGENT_PILOT_ORIGIN=https://console.pilot.example
  export AGENT_PILOT_ISSUER=https://id.pilot.example
  export AGENT_PILOT_HYPERDRIVE=11111111111111111111111111111111
fi
node --test tests/pilot.test.mjs tests/pilot-bootstrap.test.mjs tests/node-pilot.test.mjs tests/render-issuer.test.mjs tests/prepare-pilot.test.mjs
npm run build:pilot
(cd apps/web && ../../node_modules/.bin/cf deploy --prebuilt --dry-run)
