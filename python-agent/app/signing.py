"""HMAC request signing. Mirrors lib/signing.js in the web app."""

import hashlib
import hmac
import re
import time

TIMESTAMP_HEADER = "x-webpilot-timestamp"
SIGNATURE_HEADER = "x-webpilot-signature"
MAX_SKEW_SECONDS = 300


def _digest(secret: str, timestamp: str, method: str, path: str, body: bytes) -> str:
    message = f"{timestamp}.{method.upper()}.{path}.".encode() + body
    return hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()


def signature_headers(secret: str, method: str, path: str, body: bytes = b"") -> dict[str, str]:
    timestamp = str(int(time.time()))
    return {TIMESTAMP_HEADER: timestamp, SIGNATURE_HEADER: _digest(secret, timestamp, method, path, body)}


def verify_signature(secret: str, headers, method: str, path: str, body: bytes = b"") -> bool:
    timestamp = headers.get(TIMESTAMP_HEADER, "")
    signature = headers.get(SIGNATURE_HEADER, "")
    if not re.fullmatch(r"[0-9]{1,12}", timestamp) or not re.fullmatch(r"[a-f0-9]{64}", signature):
        return False
    if abs(time.time() - int(timestamp)) > MAX_SKEW_SECONDS:
        return False
    return hmac.compare_digest(signature, _digest(secret, timestamp, method, path, body))
