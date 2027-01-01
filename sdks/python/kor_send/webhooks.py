"""Check Kor Send webhook signatures (Standard Webhooks: webhook-id, webhook-timestamp, webhook-signature)."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from typing import Any, Mapping, Optional, Union


class WebhookVerificationError(Exception):
    pass


def sign_webhook(secret: str, msg_id: str, timestamp: int, payload: str) -> str:
    key = base64.b64decode(secret[6:] if secret.startswith("whsec_") else secret)
    mac = hmac.new(key, f"{msg_id}.{timestamp}.{payload}".encode(), hashlib.sha256).digest()
    return "v1," + base64.b64encode(mac).decode()


def verify_webhook(payload: Union[str, bytes], headers: Mapping[str, str], secret: str,
                   tolerance: int = 300, now: Optional[float] = None) -> Any:
    """Pass the raw body, the request headers and the signing secret. Returns the parsed event or raises."""
    body = payload.decode("utf-8") if isinstance(payload, bytes) else payload
    h = {k.lower(): v for k, v in headers.items()}
    msg_id, ts, sigs = h.get("webhook-id"), h.get("webhook-timestamp"), h.get("webhook-signature")
    if not msg_id or not ts or not sigs:
        raise WebhookVerificationError("Missing webhook-id, webhook-timestamp or webhook-signature header.")
    try:
        ts_i = int(ts)
    except ValueError as e:
        raise WebhookVerificationError("webhook-timestamp is not a number.") from e
    if abs(int(now if now is not None else time.time()) - ts_i) > tolerance:
        raise WebhookVerificationError("The webhook timestamp is too old or too new.")
    expected = sign_webhook(secret, msg_id, ts_i, body)
    if not any(hmac.compare_digest(s, expected) for s in sigs.split(" ")):
        raise WebhookVerificationError("The webhook signature does not match.")
    return json.loads(body)
