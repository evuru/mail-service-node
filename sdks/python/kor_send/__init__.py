"""Kor Send SDK for Python: email, SMS, WhatsApp and Telegram through the Kor Send API."""
from ._http import HttpClient, KorSendError
from ._version import SDK_VERSION, API_VERSIONS, CURRENT_API_VERSION, DEFAULT_BASE_URL
from .client import KorSend, KorSendV1, KorSendDevice, KorSendAccount
from .webhooks import verify_webhook, sign_webhook, WebhookVerificationError

__version__ = SDK_VERSION
__all__ = [
    "KorSend", "KorSendV1", "KorSendDevice", "KorSendAccount", "KorSendError", "HttpClient",
    "verify_webhook", "sign_webhook", "WebhookVerificationError",
    "SDK_VERSION", "API_VERSIONS", "CURRENT_API_VERSION", "DEFAULT_BASE_URL",
]
