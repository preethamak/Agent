"""Exercise the installed Python wheel from a separate process per request."""

import json
import os
import sys
from dataclasses import asdict
from pathlib import Path

from agent_identity import AgentClient, SignInError, Transaction


def main():
    request = json.load(sys.stdin)
    cert = os.environ.get("SSL_CERT_FILE")
    client = AgentClient(
        request["id"],
        Path(os.environ["AGENT_TEST_HOME"]),
        ca_bundle=Path(cert) if cert else None,
    )
    if request["op"] == "start":
        location, tx = client.start()
        return {"location": location, "transaction": asdict(tx)}
    if request["op"] == "finish":
        return asdict(
            client.finish(request["current"], Transaction(**request["transaction"]))
        )
    return {"callback": client.callback}


try:
    json.dump(main(), sys.stdout)
except (SignInError, KeyError, TypeError, ValueError) as exc:
    # Never include exception data in the test report.
    print(type(exc).__name__, file=sys.stderr)
    sys.exit(1)
