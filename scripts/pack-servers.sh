#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:-all}" in
  python|java|all) ;;
  *) echo "Choose python, java or all" >&2; exit 2 ;;
esac
mkdir -p .local/sdk
if [[ ${1:-all} != java ]]; then
  python3 -m venv .local/python-website
  python=.local/python-website/bin/python
  "$python" -m pip install --require-hashes --only-binary=:all: -r packages/python-identity/requirements-linux-py314.lock
  "$python" -m pip wheel --no-build-isolation --no-index --no-deps -w .local/sdk packages/python-identity
  "$python" -m pip install --no-index --no-deps --force-reinstall .local/sdk/agent_identity-0.1.0-py3-none-any.whl
  "$python" -m pip check
fi
if [[ ${1:-all} != python ]]; then
  mkdir -p .local/sdk/java
  mvn -B -ntp -f packages/java-identity install org.apache.maven.plugins:maven-dependency-plugin:3.11.0:build-classpath -Dmdep.outputFile=target/cp.txt
  cp packages/java-identity/target/agent-identity-0.1.0.jar .local/sdk/
  classpath="$PWD/.local/sdk/agent-identity-0.1.0.jar:$(cat packages/java-identity/target/cp.txt)"
  javac --release 17 -cp "$classpath" -d .local/sdk/java tests/consumers/Site.java
  printf '%s' "$classpath" > .local/sdk/java/cp.txt
fi
