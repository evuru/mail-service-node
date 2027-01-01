"""Kor Send clients. Resource methods come from _generated.py (built from the shared spec)."""
from __future__ import annotations

import os
from typing import Any, Callable, Optional

from ._http import HttpClient, KorSendError
from ._version import CURRENT_API_VERSION
from . import _generated as g


class KorSend:
    """API v2 client.

        ks = KorSend("ks_live_...")
        ks.emails.send({"from": "Acme <hi@acme.com>", "to": "ada@example.com", "subject": "Hi", "html": "<p>Hi</p>"})

    Errors raise KorSendError. A sending_access key can only call emails.send/batch and
    messages.send/batch; everything else needs a full_access key. ``ks.v1`` is the frozen
    v1 API with the same key (v1 accepts the app's v1 key only).
    """

    api_version = CURRENT_API_VERSION

    def __init__(self, api_key: Optional[str] = None, **options: Any):
        key = api_key or os.environ.get("KOR_SEND_API_KEY")
        if not key:
            raise ValueError("Missing API key. Pass it to KorSend(key) or set KOR_SEND_API_KEY.")
        self._key = key
        self.http = HttpClient(f"/{CURRENT_API_VERSION}", ("bearer", key), **options)
        g.attach_v2(self, self.http)
        self._v1: Optional[KorSendV1] = None

    @property
    def key_type(self) -> str:
        """'v2_key' for ks_live_ keys, 'v1_app_key' for an app's v1 key."""
        return "v2_key" if self._key.startswith("ks_live_") else "v1_app_key"

    @property
    def v1(self) -> "KorSendV1":
        if self._v1 is None:
            if self.key_type == "v2_key":
                raise ValueError("v1 only accepts an app's v1 key. Use KorSendV1(app_key).")
            self._v1 = KorSendV1(self._key, **self.http.options())
        return self._v1

    def extend(self, name: str, make: Callable[[HttpClient], Any]) -> "KorSend":
        """Adds a plug-in resource that shares this client's HTTP layer."""
        if hasattr(self, name):
            raise ValueError(f'KorSend already has "{name}".')
        setattr(self, name, make(self.http))
        return self


class KorSendV1(g.V1Root):
    """API v1, frozen: it never changes. Uses the app's v1 key (X-API-KEY)."""

    api_version = "v1"

    def __init__(self, app_key: str, **options: Any):
        if not app_key:
            raise ValueError("Missing v1 app key.")
        self.http = self._http = HttpClient("/v1", ("x-api-key", app_key), **options)
        g.attach_v1(self, self.http)


class KorSendDevice(g.DeviceRoot):
    """The phone side of the SMS device gateway, with the token from devices.create."""

    def __init__(self, device_token: str, **options: Any):
        if not device_token:
            raise ValueError("Missing device token.")
        self.http = self._http = HttpClient("/v2/device", ("device", device_token), **options)


class KorSendAccount(g.AccountRoot):
    """The dashboard side with a session token: apps, members, aliases, organisation, and switching apps."""

    @classmethod
    def login(cls, email: str, password: str, **options: Any) -> "KorSendAccount":
        """Signs in and returns an account client. The token is on ``.token``, the user on ``.user``."""
        res = HttpClient("/v1", ("none", ""), **options).request("POST", "/auth/login", body={"email": email, "password": password})
        account = cls(res["token"], **options)
        account.user = res.get("user")
        return account

    def __init__(self, session_token: str, **options: Any):
        if not session_token:
            raise ValueError("Missing session token. Use KorSendAccount.login(email, password).")
        self.token = session_token
        self.user = None
        self.http = self._http = HttpClient("/v1", ("bearer", session_token), **options)
        g.attach_account(self, self.http)
        self._active: Optional[tuple] = None

    def switch_app(self, app_id: str) -> KorSend:
        """Makes an app active and returns a KorSend client for it (you must be a member)."""
        app = self.apps.get(app_id)
        if not app.get("api_key"):
            raise KorSendError(403, "forbidden", "This app's key is not available to your account.")
        client = KorSend(app["api_key"], **self.http.options())
        self._active = (app_id, client)
        return client

    @property
    def active_app_id(self) -> Optional[str]:
        return self._active[0] if self._active else None

    @property
    def app(self) -> KorSend:
        if not self._active:
            raise RuntimeError("No active app. Call account.switch_app(app_id) first.")
        return self._active[1]

    def clear_active_app(self) -> None:
        self._active = None
