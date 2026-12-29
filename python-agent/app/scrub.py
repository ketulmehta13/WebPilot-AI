"""Keeps keys, cookies and passwords out of the log. The same patterns as lib/log.js in the web app."""

import logging
import re

HIDDEN = "[hidden]"
_I = re.IGNORECASE
PATTERNS = [
    (re.compile(r"(?<![A-Za-z0-9])(?:AIza[\w-]{30,}|AQ\.[\w-]{30,}|gsk_\w{20,}|gh[pousr]_\w{20,}|(?:sk|rk|pk)[-_](?=[\w-]*\d)[\w-]{20,}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]*)"), HIDDEN),
    (re.compile(r"([a-z][a-z0-9+.-]*://)[^\s/@:\"'<>]*:[^\s/@\"'<>]+@", _I), rf"\1{HIDDEN}@"),
    (re.compile(r"([?&#;][\w.-]*(?:token|passw(?:or)?d|pwd|secret|api_?key|signature|session_?id)=)[^&#\s\"'<>)\]]+", _I), rf"\1{HIDDEN}"),
    (re.compile(r"\b(bearer|basic)\s+[\w.~+/=-]{8,}", _I), rf"\1 {HIDDEN}"),
    (re.compile(r"((?:set-)?cookie|authorization)([\"']?\s*[:=]\s*)[^\r\n]+", _I), rf"\1\2{HIDDEN}"),
    (re.compile(r"((?:password|passwd|pwd|secret|api[_-]?key|token)[\"']?\s*[:=]\s*[\"']?)[^\s\"',}]+", _I), rf"\1{HIDDEN}"),
]


def scrub(text: str, own: tuple[str, ...] = ()) -> str:
    for secret in own:
        text = text.replace(secret, HIDDEN)
    for pattern, by in PATTERNS:
        text = pattern.sub(by, text)
    return text


class ScrubbingFormatter(logging.Formatter):
    """Works on the finished line, so it also covers tracebacks."""

    def __init__(self, inner: logging.Formatter | None, own: tuple[str, ...]):
        super().__init__()
        self.inner, self.own = inner or logging.Formatter(), own

    def format(self, record: logging.LogRecord) -> str:
        return scrub(self.inner.format(record), self.own)


def protect_logs(own: list[str]) -> None:
    """`own`: the secrets of this service, which are hidden whatever they look like."""
    secrets = tuple(s for s in own if len(s) >= 8)
    for name in ("", "uvicorn", "uvicorn.error", "uvicorn.access"):
        for handler in logging.getLogger(name).handlers:
            inner = handler.formatter
            handler.setFormatter(ScrubbingFormatter(inner.inner if isinstance(inner, ScrubbingFormatter) else inner, secrets))
