"""Loopback HTTP proxy that every browser connection goes through.

Playwright's request interception does not see redirects, and checking DNS before the browser resolves
the name again can be defeated by rebinding. The proxy resolves, checks, and connects to that same address.
"""

import asyncio
import logging
from urllib.parse import urlsplit

from app.browser.policy import NetworkPolicy
from app.errors import PolicyViolation

log = logging.getLogger("webpilot.proxy")
CONNECT_TIMEOUT = 15
BLOCKED_HEADER = "x-webpilot-blocked"


class EgressProxy:
    def __init__(self, policy: NetworkPolicy):
        self.policy = policy
        self.server: asyncio.Server | None = None
        self._clients: set[asyncio.StreamWriter] = set()

    async def start(self) -> str:
        self.server = await asyncio.start_server(self._handle, "127.0.0.1", 0, limit=128 * 1024)
        return f"http://127.0.0.1:{self.server.sockets[0].getsockname()[1]}"

    async def stop(self) -> None:
        if self.server:
            self.server.close()
            for client in list(self._clients):  # Server.close_clients() needs Python 3.13
                client.close()

    async def _handle(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        upstream = None
        self._clients.add(writer)
        try:
            head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 30)
            request_line, _, headers = head.partition(b"\r\n")
            method, target, version = request_line.decode("latin-1").split(" ")

            if method == "CONNECT":
                host, _, port = target.rpartition(":")
                upstream_reader, upstream = await self._connect(host, int(port))
                writer.write(b"HTTP/1.1 200 Connection established\r\n\r\n")
            else:
                url = urlsplit(target)
                if url.scheme != "http" or not url.hostname:
                    raise PolicyViolation("unsupported proxy request")
                upstream_reader, upstream = await self._connect(url.hostname, url.port or 80)
                path = (url.path or "/") + (f"?{url.query}" if url.query else "")
                # One request per connection, so a reused socket cannot reach a host that was not checked.
                kept = [
                    h for h in headers.split(b"\r\n")
                    if h and not h.lower().startswith((b"proxy-", b"connection:", b"keep-alive:"))
                ]
                lines = [f"{method} {path} {version}".encode("latin-1"), *kept, b"Connection: close", b"", b""]
                upstream.write(b"\r\n".join(lines))
            upload = asyncio.create_task(_pipe(reader, upstream))
            try:
                # Once the site is done or has dropped the connection, close ours too. Otherwise the page loads forever.
                await _pipe(upstream_reader, writer)
            finally:
                upload.cancel()
        except PolicyViolation as error:
            log.info("Blocked connection: %s", error)
            await _reply(writer, "403 Forbidden", str(error))
        except (OSError, TimeoutError):
            await _reply(writer, "502 Bad Gateway")
        except (ValueError, asyncio.IncompleteReadError, asyncio.LimitOverrunError):
            await _reply(writer, "400 Bad Request")
        finally:
            self._clients.discard(writer)
            for w in (upstream, writer):
                if w:
                    w.close()

    async def _connect(self, host: str, port: int):
        address = await self.policy.resolve(host, port)
        return await asyncio.wait_for(asyncio.open_connection(address, port), CONNECT_TIMEOUT)


async def _reply(writer: asyncio.StreamWriter, status: str, reason: str = "") -> None:
    try:
        blocked = f"{BLOCKED_HEADER}: {reason}\r\n" if reason else ""
        writer.write(f"HTTP/1.1 {status}\r\n{blocked}Content-Length: 0\r\nConnection: close\r\n\r\n".encode("latin-1", "replace"))
        await writer.drain()
    except OSError:
        pass


async def _pipe(source: asyncio.StreamReader, sink: asyncio.StreamWriter) -> None:
    try:
        while data := await source.read(65_536):
            sink.write(data)
            await sink.drain()
        if sink.can_write_eof():
            sink.write_eof()
    except (OSError, RuntimeError):  # uvloop raises RuntimeError when the other side has already closed
        pass
