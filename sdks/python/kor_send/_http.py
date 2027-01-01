"""HTTP layer shared by every client: JSON, auth, timeouts, retries, errors. Standard library only."""
from __future__ import annotations

import json
import os
import random
import time
import urllib.error
import urllib.parse
import urllib.request
from email.utils import parsedate_to_datetime
from typing import Any, Iterator, Mapping, Optional

from ._version import SDK_VERSION, DEFAULT_BASE_URL

_NAMES = {
    400: "bad_request", 401: "unauthorized", 403: "forbidden", 404: "not_found", 409: "conflict",
    413: "payload_too_large", 422: "validation_error", 429: "rate_limit_exceeded",
    500: "internal_server_error", 502: "bad_gateway", 503: "service_unavailable", 504: "gateway_timeout",
}
_RETRY_STATUS = {408, 409, 425, 429, 500, 502, 503, 504}


class KorSendError(Exception):
    """An API error. ``name`` is machine-readable, such as ``validation_error`` or ``restricted_api_key``."""

    def __init__(self, status_code: Optional[int], name: str, message: str, details: Optional[dict] = None):
        super().__init__(message)
        self.status_code = status_code
        self.name = name
        self.message = message
        self.details = details or {}

    def __repr__(self) -> str:
        return f"KorSendError({self.status_code}, {self.name!r}, {self.message!r})"


def error_from_response(status: int, body: Any) -> KorSendError:
    fallback = _NAMES.get(status, "internal_server_error" if status >= 500 else "api_error")
    if isinstance(body, dict):
        if isinstance(body.get("name"), str) and isinstance(body.get("message"), str):
            details = {k: v for k, v in body.items() if k not in ("statusCode", "name", "message")}
            return KorSendError(status, body["name"], body["message"], details)
        if isinstance(body.get("error"), str):
            details = {k: v for k, v in body.items() if k != "error"}
            return KorSendError(status, fallback, body["error"], details)
    text = body.strip()[:500] if isinstance(body, str) and body.strip() else f"Request failed with status {status}"
    return KorSendError(status, fallback, text)


class HttpClient:
    """Sends requests to ``base_url + prefix``. ``auth`` is ("bearer" | "x-api-key" | "device" | "none", token)."""

    def __init__(self, prefix: str, auth: tuple, *, base_url: Optional[str] = None, timeout: float = 30.0,
                 max_retries: int = 2, headers: Optional[Mapping[str, str]] = None, transport: Any = None):
        self.base_url = (base_url or os.environ.get("KOR_SEND_BASE_URL") or DEFAULT_BASE_URL).rstrip("/")
        self.prefix = prefix
        self.auth = auth
        self.timeout = timeout
        self.max_retries = max_retries
        self.headers = dict(headers or {})
        # transport(method, url, headers, body_bytes, timeout) -> (status, headers_dict, body_bytes); for tests.
        self.transport = transport or _urllib_transport

    def options(self) -> dict:
        return {"base_url": self.base_url, "timeout": self.timeout, "max_retries": self.max_retries,
                "headers": self.headers, "transport": self.transport}

    def url(self, path: str, query: Optional[Mapping[str, Any]] = None) -> str:
        url = f"{self.base_url}{self.prefix}{path}"
        q = {k: ("true" if v is True else "false" if v is False else v) for k, v in (query or {}).items() if v is not None}
        return f"{url}?{urllib.parse.urlencode(q)}" if q else url

    def request(self, method: str, path: str, *, query: Optional[Mapping[str, Any]] = None, body: Any = None,
                headers: Optional[Mapping[str, str]] = None, idempotency_key: Optional[str] = None) -> Any:
        h = {"Accept": "application/json", "User-Agent": f"kor-send-python/{SDK_VERSION}", **self.headers, **(headers or {})}
        kind, token = self.auth
        if kind == "bearer":
            h["Authorization"] = f"Bearer {token}"
        elif kind == "x-api-key":
            h["X-API-KEY"] = token
        elif kind == "device":
            h["Authorization"] = f"Device {token}"
        if idempotency_key:
            h["Idempotency-Key"] = idempotency_key
        data = None
        if body is not None:
            h["Content-Type"] = "application/json"
            data = json.dumps(body).encode("utf-8")
        can_retry = method in ("GET", "HEAD", "DELETE", "PUT") or bool(idempotency_key)
        retries = self.max_retries if can_retry else 0
        url = self.url(path, query)
        attempt = 0
        while True:
            try:
                status, resp_headers, raw = self.transport(method, url, h, data, self.timeout)
            except (TimeoutError, OSError) as e:
                if attempt < retries:
                    time.sleep(_backoff(attempt)); attempt += 1; continue
                name = "timeout" if isinstance(e, TimeoutError) or "timed out" in str(e) else "network_error"
                raise KorSendError(None, name, f"Could not reach {self.base_url}: {e}") from e
            parsed = _parse(raw, resp_headers)
            if 200 <= status < 300:
                return parsed
            retryable = status in _RETRY_STATUS and (
                status != 409 or (isinstance(parsed, dict) and parsed.get("name") == "concurrent_idempotent_requests"))
            if retryable and attempt < retries:
                time.sleep(_retry_after(resp_headers) or _backoff(attempt)); attempt += 1; continue
            raise error_from_response(status, parsed)

    def paginate(self, path: str, query: Optional[Mapping[str, Any]] = None, cursor: str = "id") -> Iterator[dict]:
        q = {"limit": 100, **(query or {})}
        while True:
            page = self.request("GET", path, query=q)
            items = page.get("data", [])
            yield from items
            if not page.get("has_more") or not items:
                return
            q["after"] = items[-1].get(cursor) or items[-1].get("id")


def _parse(raw: bytes, headers: Mapping[str, str]) -> Any:
    if not raw:
        return None
    text = raw.decode("utf-8", errors="replace")
    ctype = {k.lower(): v for k, v in headers.items()}.get("content-type", "")
    if "json" in ctype:
        try:
            return json.loads(text)
        except ValueError:
            return text
    return text


def _backoff(attempt: int) -> float:
    return min(8.0, 0.5 * 2 ** attempt) * (0.75 + random.random() * 0.5)


def _retry_after(headers: Mapping[str, str]) -> Optional[float]:
    v = {k.lower(): val for k, val in headers.items()}.get("retry-after")
    if not v:
        return None
    try:
        return min(60.0, max(0.0, float(v)))
    except ValueError:
        try:
            return min(60.0, max(0.0, parsedate_to_datetime(v).timestamp() - time.time()))
        except (TypeError, ValueError):
            return None


def _urllib_transport(method: str, url: str, headers: dict, body: Optional[bytes], timeout: float):
    req = urllib.request.Request(url, data=body, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, dict(resp.headers.items()), resp.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers.items()) if e.headers else {}, e.read() or b""
