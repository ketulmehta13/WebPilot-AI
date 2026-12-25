"""Wakes the web app regularly, so it can start scheduled workflows. The web app owns the schedules; serverless hosts have no clock."""

import asyncio
import logging
import uuid

import httpx

from app.config import Settings
from app.services.store import Store
from app.signing import signature_headers

log = logging.getLogger("webpilot.scheduler")

TICK_PATH = "/api/webhooks/scheduler"
INTERVAL_SECONDS = 30


class Scheduler:
    def __init__(self, store: Store, settings: Settings, client: httpx.AsyncClient | None = None):
        self.store = store
        self.url = settings.web_app_url.rstrip("/") + TICK_PATH
        self.secret = settings.agent_service_secret.get_secret_value()
        self.client = client or httpx.AsyncClient(timeout=60)

    async def run(self) -> None:
        while True:
            try:
                await self.tick()
            except Exception as error:
                log.warning("Schedule check failed (%s)", error or type(error).__name__)
            await asyncio.sleep(5)

    async def tick(self) -> bool:
        """The lock is left to expire, so all engine instances together make one call per interval."""
        if not await self.store.lock("tick", uuid.uuid4().hex, INTERVAL_SECONDS):
            return False
        body = b"{}"
        headers = signature_headers(self.secret, "POST", TICK_PATH, body) | {"content-type": "application/json"}
        response = await self.client.post(self.url, content=body, headers=headers)
        response.raise_for_status()
        return True
