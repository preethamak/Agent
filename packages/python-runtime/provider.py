"""Endpoints belong to the operator. No website or tool call may choose them."""

import os
import re
from http.client import HTTPConnection, HTTPSConnection
from urllib.parse import urlsplit

_HOST = re.compile(r"https://(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}")
_TEST = ("https://localhost:3210", "https://127.0.0.1:4310")


def origins(env):
    console = env.get("AGENT_PILOT_ORIGIN")
    issuer = env.get("AGENT_PILOT_ISSUER")
    testing = env.get("AGENT_TEST_DB") == "1"
    if console is None and issuer is None:
        port = 3210 if testing else 3000
        return f"http://127.0.0.1:{port}", "http://127.0.0.1:4310"
    if testing and (console, issuer) == _TEST:
        return _TEST
    if console == issuer or any(
        not value
        or len(value) > 261
        or not _HOST.fullmatch(value)
        or value.endswith(".localhost")
        for value in (console, issuer)
    ):
        raise ValueError("Configure separate HTTPS console and issuer origins")
    return console, issuer


CONSOLE, ISSUER = origins(os.environ)


def connection(origin):
    if origin not in (CONSOLE, ISSUER):
        raise ValueError("Unknown endpoint")
    url = urlsplit(origin)
    transport = HTTPSConnection if url.scheme == "https" else HTTPConnection
    return transport(url.hostname, url.port, timeout=6)


def browser_args():
    if (CONSOLE, ISSUER) != _TEST:
        return []
    pin = os.environ.get("AGENT_TEST_TLS_PIN", "")
    if not re.fullmatch(r"[A-Za-z0-9+/]{43}=", pin):
        raise ValueError("Missing test certificate pin")
    return [
        "--ignore-certificate-errors-spki-list=" + pin,
        "--host-resolver-rules=MAP partner.example.org:443 127.0.0.1:4456",
    ]
