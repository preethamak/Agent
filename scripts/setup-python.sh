#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../packages/python-runtime"
python3 -c 'import platform,sys
if sys.version_info[:2] != (3,14) or sys.platform!="linux" or platform.machine()!="x86_64":
    sys.exit("The tested wheel lock requires CPython 3.14 on Linux x86_64.")'
python3 -m venv .venv
.venv/bin/python -m pip install --only-binary=:all: --require-hashes -r requirements-linux-py314.lock
.venv/bin/python -m pip check
.venv/bin/python -m playwright install chromium
