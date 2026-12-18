#!/usr/bin/env bash
# No external issuer, personal browser or Cloudflare account participates.
set -euo pipefail
cd "$(dirname "$0")/.."
unset AGENT_PILOT_ORIGIN AGENT_PILOT_ISSUER AGENT_PILOT_HYPERDRIVE
unset AGENT_TEST_HTTPS AGENT_TEST_KMS AGENT_MCP_HOST AGENT_WEBSITE_SDK AGENT_TEST_TLS_PIN
npm run test:python
npm run lint:servers
npm run sdk:all
node --test tests/consumers/contract.mjs tests/consumers/react.mjs tests/codex-host/skills.test.mjs
npm run test:host:smoke
npm run build:pilot
export AGENT_TEST_NODE_ISSUER=1 AGENT_TEST_HTTPS=1 AGENT_TEST_SDK=1 AGENT_SECOND_RUNTIME=python
# Each run gets a new database, browser contexts, TLS certificate and installation keys.
for sdk in node python java; do
  echo "HTTPS | Fieldnotes $sdk | Margin Node | Node and Python MCP installations"
  scenarios=(tests/provider.spec.mjs tests/partner.spec.mjs)
  # Account recovery depends on the console and origin, not the website SDK.
  if [[ "$sdk" = node ]]; then
    scenarios+=(tests/operator.spec.ts tests/discovery.spec.ts tests/onboarding.spec.ts)
  fi
  AGENT_WEBSITE_SDK="$sdk" bash scripts/check-worker.sh "${scenarios[@]}"
done
echo "HTTPS | Fieldnotes and Margin Node | Node and Codex app-server with Python MCP"
AGENT_MCP_HOST=codex bash scripts/check-worker.sh tests/provider.spec.mjs
