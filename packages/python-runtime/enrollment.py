"""Operator-only local pairing. No enrollment tool is exposed over MCP."""

import base64
import hashlib
import json
import os
import re
import stat
import sys
from datetime import UTC, datetime
from getpass import getpass
from http.client import HTTPConnection
from pathlib import Path

from cryptography.hazmat.primitives import serialization as ser
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

UUID = re.compile(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")
ROOT = Path(__file__).resolve().parents[2]


def home():
    if os.environ.get("AGENT_TEST_DB") == "1":
        return Path(os.environ["AGENT_TEST_HOME"])
    return ROOT / ".local" / "python-installations"


def encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def require_id(value):
    if not isinstance(value, str) or not UUID.fullmatch(value):
        raise ValueError("Invalid identifier")
    return value


def call_local(port, path, data=None):
    """Only loopback. No ambient proxy, redirects, browser state or user login."""
    conn = HTTPConnection("127.0.0.1", port, timeout=6)
    try:
        if data is None:
            conn.request("GET", path)
        else:
            conn.request(
                "POST",
                path,
                json.dumps(data).encode(),
                {"Content-Type": "application/json"},
            )
        response = conn.getresponse()
        if response.status != 200:
            raise ValueError("Request unavailable")
        body = response.read(8193)
        if len(body) > 8192:
            raise ValueError("Unexpected response")
        return json.loads(body)
    finally:
        conn.close()


def check_private(info, kind):
    if not kind(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError("Private installation storage required")


def load_installation():
    installation = require_id(os.environ["AGENT_INSTALLATION"])
    folder = home() / installation
    check_private(folder.lstat(), stat.S_ISDIR)
    fd = os.open(
        folder / "installation.json", os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    )
    with os.fdopen(fd, "rb") as f:
        check_private(os.fstat(f.fileno()), stat.S_ISREG)
        state = json.loads(f.read(8192))
    key = ser.load_pem_private_key(state["key"].encode(), password=None)
    if not isinstance(key, Ed25519PrivateKey) or installation != state["installation"]:
        raise ValueError("Invalid installation")
    return installation, key, frozenset(require_id(site) for site in state["sites"])


def pair(request_id):
    port = 3210 if os.environ.get("AGENT_TEST_DB") == "1" else 3000

    def request(**fields):
        return call_local(
            port, "/api/enrollment", {"id": require_id(request_id), **fields}
        )

    data = request(action="describe")
    installation = require_id(data["installation"])
    agent = require_id(data["agent"])
    expires = datetime.fromisoformat(data["expires"])
    if data["id"] != request_id or expires <= datetime.now(UTC):
        raise ValueError("Pairing request unavailable")
    if data["replaces"] is not None:
        require_id(data["replaces"])
    if not isinstance(data["sites"], list) or not data["sites"]:
        raise ValueError("Select registered websites")
    sites = [require_id(site) for site in data["sites"]]
    key = Ed25519PrivateKey.generate()
    public = (
        key.public_key()
        .public_bytes(ser.Encoding.PEM, ser.PublicFormat.SubjectPublicKeyInfo)
        .decode()
    )
    message = [
        "agent.local.enroll.v1",
        request_id,
        installation,
        agent,
        data["replaces"],
        sites,
        data["label"],
        data["expires"],
        public,
    ]
    signature = key.sign(
        json.dumps(message, ensure_ascii=False, separators=(",", ":")).encode()
    )
    root = home()
    root.mkdir(parents=True, mode=0o700, exist_ok=True)
    check_private(root.lstat(), stat.S_ISDIR)
    directory = root / installation
    directory.mkdir(mode=0o700)
    record = {
        "installation": installation,
        "sites": sites,
        "key": key.private_bytes(
            ser.Encoding.PEM, ser.PrivateFormat.PKCS8, ser.NoEncryption()
        ).decode(),
    }
    path = directory / "installation.json"
    with os.fdopen(
        os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w"
    ) as f:
        json.dump(record, f)
        f.flush()
        os.fsync(f.fileno())
    proof = request(action="prove", publicKey=public, signature=encode(signature))
    digest = hashlib.sha256(public.encode()).hexdigest()[:32]
    fingerprint = " ".join(re.findall(".{4}", digest))
    if proof.get("status") != "pending" or proof.get("fingerprint") != fingerprint:
        raise ValueError("Pairing response mismatch")
    return {
        "installation": installation,
        "fingerprint": fingerprint,
        "status": "pending",
    }


if __name__ == "__main__":
    try:
        code = (
            getpass("Pairing request ID: ")
            if sys.stdin.isatty()
            else sys.stdin.readline()
        )
        result = pair(code.strip())
        if sys.stdin.isatty():
            print("Waiting for approval. Check all eight groups in the console.")
            print("Fingerprint", result["fingerprint"])
            print("Installation", result["installation"])
        else:
            print(json.dumps(result))
    except (OSError, ValueError, TypeError, KeyError, EOFError):
        sys.exit(
            "Pairing failed. Check the active request, selected websites and private directory."
        )
