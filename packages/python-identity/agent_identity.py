"""Server-side client for Continue with Agent's local development issuer."""

import json
import os
import re
import stat
from dataclasses import dataclass
from pathlib import Path
from secrets import token_urlsafe
from time import time
from urllib.parse import parse_qs, urlsplit

import requests
from authlib.common.errors import AuthlibBaseError
from authlib.integrations.requests_client import OAuth2Session
from authlib.oauth2.rfc7523 import PrivateKeyJWT
from authlib.oidc.core import CodeIDToken
from joserfc import jwt
from joserfc.errors import JoseError
from joserfc.jwk import ECKey, KeySet

ISSUER = "http://127.0.0.1:4310"
_CALLBACK = re.compile(
    r"http://127\.0\.0\.(?:[4-9]|[1-9][0-9]):[1-9][0-9]{3,4}(?:/[A-Za-z0-9_-]+)+"
)


class SignInError(Exception):
    """The website must discard this transaction and offer a new sign-in."""


@dataclass(frozen=True, repr=False)
class Transaction:
    verifier: str
    state: str
    nonce: str
    expires: int


@dataclass(frozen=True, repr=False)
class AgentIdentity:
    issuer: str
    subject: str


def _require(ok):
    if not ok:
        raise SignInError("Agent sign-in unavailable")


def _registration(home: Path, client_id: str):
    _require(re.fullmatch(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}", client_id))
    folder = home / "websites" / client_id
    info = folder.lstat()
    _require(
        stat.S_ISDIR(info.st_mode)
        and info.st_uid == os.getuid()
        and not info.st_mode & 0o077
    )
    fd = os.open(folder / "client.json", os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, encoding="utf-8") as file:
        info = os.fstat(file.fileno())
        _require(
            stat.S_ISREG(info.st_mode)
            and info.st_size <= 8192
            and info.st_uid == os.getuid()
            and not info.st_mode & 0o077
        )
        config = json.load(file)
    _require(config["id"] == client_id)
    return config


class AgentClient:
    """Construct once at startup using a private local website registration."""

    def __init__(self, client_id: str, home: Path = Path(".local")):
        try:
            config = _registration(home, client_id)
            callback = config["callback"]
            _require(len(callback) <= 180 and _CALLBACK.fullmatch(callback))
            url = urlsplit(callback)
            _require(
                url.port >= 1024
                and url.path
                not in {"/workspace", "/auth/agent/start", "/pending", "/logout"}
            )
            self._key = ECKey.import_key(config["pem"])
            _require(self._key.curve_name == "P-256" and self._key.is_private)
            self.client_id = client_id
            self.callback = callback
        except (OSError, ValueError, TypeError, KeyError, JoseError, SignInError):
            raise SignInError("Check the local website registration") from None

    def _session(self):
        client = OAuth2Session(
            self.client_id,
            self._key,
            redirect_uri=self.callback,
            token_endpoint_auth_method="private_key_jwt",
            scope="openid",
            code_challenge_method="S256",
            default_timeout=5,
        )
        client.trust_env = False
        return client

    def start(self) -> tuple[str, Transaction]:
        tx = Transaction(
            token_urlsafe(48),
            token_urlsafe(),
            token_urlsafe(),
            int(time() * 1000) + 120000,
        )
        with self._session() as client:
            location, _ = client.create_authorization_url(
                ISSUER + "/auth",
                state=tx.state,
                nonce=tx.nonce,
                prompt="login",
                code_verifier=tx.verifier,
            )
        return location, tx

    def finish(self, current: str, transaction: Transaction) -> AgentIdentity:
        """Pass the transaction removed from the server's browser-bound store."""
        try:
            return self._exchange(current, transaction)
        except (
            AuthlibBaseError,
            JoseError,
            requests.RequestException,
            KeyError,
            TypeError,
            ValueError,
        ):
            # Library errors can contain a response body or a callback query.
            raise SignInError("Agent sign-in unavailable") from None

    def _exchange(self, current, tx):
        _require(isinstance(current, str) and isinstance(tx, Transaction))
        _require(type(tx.expires) is int and tx.expires > time() * 1000)
        _require(
            all(isinstance(v, str) and v for v in (tx.state, tx.nonce, tx.verifier))
        )
        path, _, query = current.partition("?")
        _require(path == self.callback and "#" not in current)
        params = parse_qs(
            query, keep_blank_values=True, strict_parsing=True, max_num_fields=16
        )
        _require(all(len(v) == 1 for v in params.values()) and "error" not in params)
        _require(
            params["state"] == [tx.state]
            and params["iss"] == [ISSUER]
            and params["code"][0]
        )
        with self._session() as client:
            client.register_client_auth_method(
                PrivateKeyJWT(
                    ISSUER + "/token", alg="ES256", claims={"exp": int(time()) + 60}
                )
            )
            result = client.fetch_token(
                ISSUER + "/token",
                grant_type="authorization_code",
                code=params["code"][0],
                code_verifier=tx.verifier,
                allow_redirects=False,
            )
        with requests.Session() as http:
            http.trust_env = False
            response = http.get(ISSUER + "/jwks", timeout=5, allow_redirects=False)
            _require(response.status_code == 200)
            keys = KeySet.import_key_set(response.json())
        token = jwt.decode(result["id_token"], keys, algorithms=["RS256"])
        claims = CodeIDToken(
            token.claims,
            token.header,
            params={
                "nonce": tx.nonce,
                "client_id": self.client_id,
                "access_token": result["access_token"],
            },
        )
        claims.validate()
        _require(claims["iss"] == ISSUER and claims["aud"] == self.client_id)
        _require(
            claims["actor_type"] == "agent"
            and isinstance(claims["sub"], str)
            and claims["sub"].strip()
        )
        return AgentIdentity(ISSUER, claims["sub"])
