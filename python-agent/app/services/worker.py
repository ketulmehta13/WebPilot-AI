"""Takes tasks from the queue. A task whose worker dies is picked up again from its last checkpoint."""

import asyncio
import logging
import uuid

from app.services.runner import Runner
from app.services.store import Store

log = logging.getLogger("webpilot.worker")

MAX_ATTEMPTS = 3
REPORT_SECONDS = 20


class Worker:
    def __init__(self, store: Store, runner: Runner, concurrency: int, *, lock_seconds: int = 45, heartbeat: float = 10):
        self.store, self.runner, self.concurrency = store, runner, concurrency
        self.lock_seconds, self.heartbeat = lock_seconds, heartbeat
        self.id, self.running = uuid.uuid4().hex, 0
        # Longer than the lock, so by the time a job counts as abandoned its lock has expired.
        self.stale_ms = (lock_seconds + 15) * 1000

    async def run(self) -> None:
        await self.store.ensure_group()
        try:
            await asyncio.gather(self._report(), *(self._loop(uuid.uuid4().hex) for _ in range(self.concurrency)))
        finally:
            await self.store.remove_worker(self.id)

    async def report(self) -> None:
        await self.store.report_worker(self.id, self.running, self.concurrency)

    async def _report(self) -> None:
        while True:
            try:
                await self.report()
            except Exception:
                log.exception("Could not report the worker")
            await asyncio.sleep(REPORT_SECONDS)

    async def _loop(self, consumer: str) -> None:
        while True:
            try:
                await self.store.wake_expired()
                job = await self.store.next_job(consumer, self.stale_ms)
                if job:
                    await self.process(consumer, *job)
            except Exception:
                log.exception("Worker loop error")
                await asyncio.sleep(2)

    async def process(self, consumer: str, entry_id: str, task_id: str) -> None:
        lock = f"run:{task_id}"
        if not await self.store.lock(lock, consumer, self.lock_seconds):
            await self.store.finish_job(entry_id)  # duplicate entry: another worker is running this task
            return
        beat = asyncio.create_task(self._keep_alive(consumer, entry_id, lock))
        self.running += 1
        try:
            if await self._attempt(task_id):
                await self.store.unlock(lock, consumer)  # first, so a resume cannot be mistaken for a duplicate
                await self.store.park(task_id)
            await self.store.finish_job(entry_id)  # not reached on shutdown, so another worker takes over
        finally:
            self.running -= 1
            beat.cancel()
            await self.store.unlock(lock, consumer)

    async def _attempt(self, task_id: str) -> bool:
        """Returns True if the task was parked."""
        spec, meta = await self.store.spec(task_id), await self.store.meta(task_id)
        if spec is None or "final" in meta or "parked" in meta:
            return False
        attempts = await self.store.redis.hincrby(self.store.key(task_id), "attempts", 1)
        if attempts > MAX_ATTEMPTS:
            message = "The agent engine was interrupted too many times while working on this task."
            await self.store.set_status(task_id, "failed", message, {"code": "INTERRUPTED", "message": message})
            return False
        log.info("Running task %s (attempt %d)", task_id, attempts)
        return await self.runner.run(spec)

    async def _keep_alive(self, consumer: str, entry_id: str, lock: str) -> None:
        while True:
            await asyncio.sleep(self.heartbeat)
            try:
                await self.store.extend_lock(lock, consumer, self.lock_seconds)
                await self.store.keep_job(consumer, entry_id)
            except Exception:
                log.exception("Heartbeat failed")
