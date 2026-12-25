"""Delivers task events to the web app: in order, signed, at least once."""

import asyncio
import json
import logging
import time
import uuid

import httpx

from app.config import Settings
from app.services.store import TTL, UNDELIVERED, Store
from app.signing import signature_headers

log = logging.getLogger("webpilot.dispatcher")

CALLBACK_PATH = "/api/webhooks/agent"
MAX_EVENTS = 20
MAX_BYTES = 3_500_000  # Vercel rejects request bodies above 4.5 MB
MAX_BACKOFF = 60


class Dispatcher:
    def __init__(self, store: Store, settings: Settings, client: httpx.AsyncClient | None = None):
        self.store = store
        self.url = settings.web_app_url.rstrip("/") + CALLBACK_PATH
        self.secret = settings.agent_service_secret.get_secret_value()
        self.client = client or httpx.AsyncClient(timeout=25)
        self.retry_at: dict[str, tuple[float, float]] = {}  # task id -> (not before, current delay)

    async def run(self) -> None:
        while True:
            try:
                await self.flush_all()
            except Exception:
                log.exception("Dispatcher pass failed")
            await asyncio.sleep(0.4)

    async def flush_all(self) -> None:
        due = [
            t for t in await self.store.redis.smembers(UNDELIVERED)
            if self.retry_at.get(t, (0, 0))[0] <= time.monotonic()
        ]
        await asyncio.gather(*(self.flush(t) for t in due[:50]))

    async def flush(self, task_id: str) -> None:
        """Send everything outstanding for one task. A lock keeps two processes from reordering events."""
        token, lock = uuid.uuid4().hex, f"deliver:{task_id}"
        if not await self.store.lock(lock, token, 60):
            return
        try:
            while await self._send_batch(task_id):
                await self.store.extend_lock(lock, token, 60)
            self.retry_at.pop(task_id, None)
        except (httpx.HTTPError, DeliveryFailed) as error:
            delay = min(MAX_BACKOFF, self.retry_at.get(task_id, (0, 0.5))[1] * 2)
            self.retry_at[task_id] = (time.monotonic() + delay, delay)
            log.warning("Callback for %s failed (%s); retrying in %.0fs", task_id, error or type(error).__name__, delay)
        finally:
            await self.store.unlock(lock, token)

    async def _send_batch(self, task_id: str) -> bool:
        redis, events_key = self.store.redis, self.store.key(task_id, "events")
        sent_key = self.store.key(task_id, "sent")
        sent = int(await redis.get(sent_key) or 0)
        raw = await redis.lrange(events_key, sent, sent + MAX_EVENTS - 1)
        if not raw:
            await redis.srem(UNDELIVERED, task_id)
            if await redis.llen(events_key) > sent:  # an event slipped in just before the removal
                await redis.sadd(UNDELIVERED, task_id)
            return False

        batch, size = [], 0
        for item in raw:
            if batch and size + len(item) > MAX_BYTES:
                break
            batch.append(item)
            size += len(item)

        status = await self._post(task_id, batch)
        if status in (400, 413) and len(batch) > 1:
            batch = batch[:1]  # find the offending event by going one at a time
            status = await self._post(task_id, batch)
        if status in (400, 413):
            log.error("Web app rejected event for %s, skipping it: %s", task_id, batch[0][:300])
        elif status != 200:
            raise DeliveryFailed(f"HTTP {status}")

        await redis.set(sent_key, sent + len(batch), ex=TTL)
        for offset, item in enumerate(batch):
            event = json.loads(item)
            if event["payload"].pop("image", None):  # delivered screenshots need not stay in Redis
                await redis.lset(events_key, sent + offset, json.dumps(event))
        return True

    async def _post(self, task_id: str, batch: list[str]) -> int:
        body = f'{{"taskId":"{task_id}","events":[{",".join(batch)}]}}'.encode()
        headers = signature_headers(self.secret, "POST", CALLBACK_PATH, body) | {"content-type": "application/json"}
        response = await self.client.post(self.url, content=body, headers=headers)
        if response.status_code == 200 and response.json().get("stop"):
            await self.store.set_flag(task_id, "cancel")
        return response.status_code


class DeliveryFailed(Exception):
    pass
