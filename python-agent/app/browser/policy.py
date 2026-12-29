"""Which hosts a task may reach."""

import asyncio
import ipaddress
import json
import socket
from pathlib import Path
from urllib.parse import urlsplit

from app.errors import PolicyViolation

ALLOWED_PORTS = {80, 443, 8080, 8443}
# Ranges that embed an IPv4 address and could smuggle a private one past `is_global`.
TRANSLATED = [ipaddress.ip_network(n) for n in ("64:ff9b::/96", "64:ff9b:1::/48", "2002::/16", "2001::/32")]


_LIST = json.loads(Path(__file__).with_name("blocked_sites.json").read_text(encoding="utf-8"))
_KINDS = {"banking": "banking or payment", "government": "government", "health": "health", "adult": "adult"}


def blocked_category(host: str) -> str | None:
    """Sites that no task may open, whatever the user says. The same rules as lib/blocked-sites.js in the web app."""
    parts = host.rstrip(".").lower().split(".")
    host, ending, before = ".".join(parts), parts[-1], parts[-2] if len(parts) > 1 else ""
    words = [word for part in parts[:-1] for word in part.split("-")]
    for category in _KINDS:
        rules = {"words": [], "firstWords": [], "lastWords": [], "not": [], "endings": [], "beforeCountry": [], "domains": [], **_LIST[category]}
        if ending in rules["endings"] or (len(ending) == 2 and before in rules["beforeCountry"]) or _matches(host, rules["domains"]):
            return category
        for word in words:
            if word not in rules["not"] and (
                any(w in word for w in rules["words"]) or word.startswith(tuple(rules["firstWords"])) or word.endswith(tuple(rules["lastWords"]))
            ):
                return category
    return None


def _refuse_blocked(host: str) -> None:
    if category := blocked_category(host):
        raise PolicyViolation(f"{host} is a {_KINDS[category]} site. WebPilot does not open banking, government, health or adult sites.")


def _matches(host: str, domains: list[str]) -> bool:
    return any(host == d or host.endswith(f".{d}") for d in domains)


class NetworkPolicy:
    def __init__(self, allowed: list[str], blocked: list[str], allow_private: bool = False):
        self.allowed, self.blocked, self.allow_private = allowed, blocked, allow_private

    def check_page(self, url: str) -> None:
        """Rules for pages the agent visits. Raises PolicyViolation."""
        if url == "about:blank":
            return
        try:
            parts = urlsplit(url)
            host = (parts.hostname or "").rstrip(".").lower()
            parts.port  # noqa: B018 - raises ValueError for a malformed port
        except ValueError as error:
            raise PolicyViolation("That is not a valid URL.") from error
        if parts.scheme not in ("http", "https") or not host:
            raise PolicyViolation("Only http and https pages can be opened.")
        if parts.username or parts.password:
            raise PolicyViolation("URLs with embedded credentials are not allowed.")
        _refuse_blocked(host)
        if _matches(host, self.blocked):
            raise PolicyViolation(f"{host} is on your blocklist.")
        if self.allowed and not _matches(host, self.allowed):
            raise PolicyViolation(f"{host} is not on this task's list of allowed websites.")

    async def resolve(self, host: str, port: int) -> str:
        """Rules for every connection, subresources included. Returns the exact address to connect to."""
        host = host.strip("[]").rstrip(".").lower()
        _refuse_blocked(host)  # again here, because a page can redirect
        if _matches(host, self.blocked):
            raise PolicyViolation(f"{host} is blocked")
        if not self.allow_private and port not in ALLOWED_PORTS:
            raise PolicyViolation(f"port {port} is not allowed")
        try:
            infos = await asyncio.get_running_loop().getaddrinfo(host, port, type=socket.SOCK_STREAM)
        except OSError as error:
            raise ConnectionError(f"cannot resolve {host}") from error
        addresses = [info[4][0] for info in infos]
        if not self.allow_private and not all(is_public(a) for a in addresses):
            raise PolicyViolation(f"{host} points to a private network address")
        # Prefer IPv4: many container hosts have no IPv6 route.
        return next((a for a in addresses if ":" not in a), addresses[0])


def is_public(address: str) -> bool:
    ip = ipaddress.ip_address(address.split("%")[0])
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        elif any(ip in network for network in TRANSLATED):
            return False
    # 168.63.129.16 is Azure's internal platform endpoint, although its range is public.
    return ip.is_global and not ip.is_multicast and str(ip) != "168.63.129.16"
