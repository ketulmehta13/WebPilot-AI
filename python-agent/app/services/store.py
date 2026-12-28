"""Persistent task state in Redis: spec, status, control flags, event log, checkpoints and the work queue."""

import json
import time
import uuid
from datetime import UTC, datetime

from redis.asyncio import Redis
from redis.exceptions import ResponseError

from app.schemas import TaskSpec

TTL = 3 * 86_400
QUEUE = "wp:queue"
GROUP = "workers"
UNDELIVERED = "wp:undelivered"
WORKERS = "wp:worker:"
WORKER_TTL = 90
WAITING = "wp:waiting"  # parked tasks by the time their approval request expires
TERMINAL = {"completed", "failed", "cancelled"}


def _now() -> str:
    return datetime.now(UTC).isoformat()


class Store:
    def __init__(self, redis: Redis):
        self.redis = redis

    @staticmethod
    def key(task_id: str, part: str = "meta") -> str:
        return f"wp:task:{task_id}:{part}"

    # ── queue ────────────────────────────────────────────────────────────────
    async def ensure_group(self) -> None:
        try:
            await self.redis.xgroup_create(QUEUE, GROUP, id="0", mkstream=True)
        except ResponseError as error:
            if "BUSYGROUP" not in str(error):
                raise

    async def enqueue(self, spec: TaskSpec) -> bool:
        """Accept a task once. Returns False if this task id was already accepted."""
        meta = self.key(spec.taskId)
        await self.redis.set(self.key(spec.taskId, "spec"), spec.model_dump_json(), nx=True, ex=TTL)
        if await self.redis.hexists(meta, "queued"):
            return False
        await self.redis.hsetnx(meta, "status", "queued")
        # Queue first, mark second: a crash in between can only produce a duplicate entry, which workers drop.
        await self.redis.xadd(QUEUE, {"task": spec.taskId}, maxlen=10_000, approximate=True)
        await self.redis.hset(meta, "queued", _now())
        await self.redis.expire(meta, TTL)
        return True

    async def next_job(self, consumer: str, stale_ms: int, block_ms: int = 2000) -> tuple[str, str] | None:
        """Next (entry id, task id): first a job whose worker died, then a new one."""
        claimed = await self.redis.xautoclaim(QUEUE, GROUP, consumer, min_idle_time=stale_ms, count=1)
        entries = claimed[1]
        if not entries:
            batch = await self.redis.xreadgroup(GROUP, consumer, {QUEUE: ">"}, count=1, block=block_ms)
            entries = batch[0][1] if batch else []
        if not entries:
            return None
        entry_id, fields = entries[0]
        return entry_id, fields["task"]

    async def keep_job(self, consumer: str, entry_id: str) -> None:
        """Reset the idle clock so nobody else claims a job that is still running."""
        await self.redis.xclaim(QUEUE, GROUP, consumer, min_idle_time=0, message_ids=[entry_id], justid=True)

    async def finish_job(self, entry_id: str) -> None:
        await self.redis.xack(QUEUE, GROUP, entry_id)
        await self.redis.xdel(QUEUE, entry_id)

    async def park(self, task_id: str) -> None:
        """Take a waiting task off the queue. If the user answered in the meantime, put it straight back."""
        await self.set_flag(task_id, "parked")
        meta, waiting = await self.meta(task_id), await self.waiting(task_id)
        if "cancel" in meta:
            await self.set_status(task_id, "cancelled", "Cancelled")
            return
        if waiting:
            await self.redis.zadd(WAITING, {task_id: waiting["expires"]})
        if waiting or "pause" not in meta:
            await self.unpark(task_id)

    async def unpark(self, task_id: str) -> None:
        """Queue a parked task again, unless it still waits for an approval."""
        waiting = await self.waiting(task_id)
        if waiting and time.time() <= waiting["expires"] and not await self.decision(task_id, waiting["id"]):
            return
        await self.redis.zrem(WAITING, task_id)
        if await self.redis.hdel(self.key(task_id), "parked"):  # only one caller gets to queue it again
            await self.redis.hdel(self.key(task_id), "attempts")
            await self.redis.xadd(QUEUE, {"task": task_id}, maxlen=10_000, approximate=True)

    async def wake_expired(self) -> None:
        """Let tasks go on whose approval request nobody answered in time."""
        for task_id in await self.redis.zrangebyscore(WAITING, 0, time.time(), start=0, num=20):
            await self.unpark(task_id)

    # ── workers ──────────────────────────────────────────────────────────────
    async def report_worker(self, worker_id: str, running: int, capacity: int) -> None:
        """A worker's sign of life. It disappears by itself when the worker stops reporting."""
        await self.redis.set(WORKERS + worker_id, json.dumps({"running": running, "capacity": capacity}), ex=WORKER_TTL)

    async def remove_worker(self, worker_id: str) -> None:
        await self.redis.delete(WORKERS + worker_id)

    async def workers(self) -> list[dict]:
        keys = [key async for key in self.redis.scan_iter(match=WORKERS + "*", count=1000)]
        return [json.loads(raw) for raw in (await self.redis.mget(keys) if keys else []) if raw]

    # ── locks ────────────────────────────────────────────────────────────────
    async def lock(self, name: str, token: str, seconds: int) -> bool:
        return bool(await self.redis.set(f"wp:lock:{name}", token, nx=True, ex=seconds))

    async def extend_lock(self, name: str, token: str, seconds: int) -> bool:
        if await self.redis.get(f"wp:lock:{name}") != token:
            return False
        return bool(await self.redis.expire(f"wp:lock:{name}", seconds))

    async def unlock(self, name: str, token: str) -> None:
        if await self.redis.get(f"wp:lock:{name}") == token:
            await self.redis.delete(f"wp:lock:{name}")

    # ── task state ───────────────────────────────────────────────────────────
    async def spec(self, task_id: str) -> TaskSpec | None:
        raw = await self.redis.get(self.key(task_id, "spec"))
        return TaskSpec.model_validate_json(raw) if raw else None

    async def meta(self, task_id: str) -> dict[str, str]:
        return await self.redis.hgetall(self.key(task_id))

    async def set_flag(self, task_id: str, name: str, on: bool = True) -> None:
        if on:
            await self.redis.hset(self.key(task_id), name, "1")
        else:
            await self.redis.hdel(self.key(task_id), name)

    async def set_status(self, task_id: str, status: str, message: str, error: dict | None = None) -> bool:
        """Record and announce a status. Only the first terminal status counts; nothing follows it."""
        meta = self.key(task_id)
        if status in TERMINAL:
            if not await self.redis.hsetnx(meta, "final", status):
                return False
        elif await self.redis.hexists(meta, "final"):
            return False
        await self.redis.hset(meta, "status", status)
        await self.emit(task_id, "status", {"status": status, "error": error}, message=message)
        return True

    async def save_state(self, task_id: str, state: dict) -> None:
        await self.redis.set(self.key(task_id, "state"), json.dumps(state), ex=TTL)

    async def load_state(self, task_id: str) -> dict | None:
        raw = await self.redis.get(self.key(task_id, "state"))
        return json.loads(raw) if raw else None

    async def save_result(self, task_id: str, result: dict) -> None:
        await self.redis.set(self.key(task_id, "result"), json.dumps(result), ex=TTL)

    async def result(self, task_id: str) -> dict | None:
        raw = await self.redis.get(self.key(task_id, "result"))
        return json.loads(raw) if raw else None

    # ── events ───────────────────────────────────────────────────────────────
    async def emit(
        self, task_id: str, type_: str, payload: dict, *,
        agent: str | None = None, message: str = "", url: str | None = None, progress: int | None = None,
    ) -> int:
        """Append to the task's event log. The dispatcher delivers it to the web app."""
        seq = await self.redis.hincrby(self.key(task_id), "seq", 1)
        event = {
            "seq": seq, "type": type_, "at": _now(), "agent": agent, "message": message,
            "url": url, "progress": progress, "payload": payload,
        }
        log = self.key(task_id, "events")
        await self.redis.rpush(log, json.dumps(event))
        await self.redis.expire(log, TTL)
        await self.redis.sadd(UNDELIVERED, task_id)
        return seq

    async def events(self, task_id: str, after: int = 0) -> list[dict]:
        """Event log without image data, which is only sent through the signed callback."""
        events = [json.loads(e) for e in await self.redis.lrange(self.key(task_id, "events"), 0, -1)]
        for event in events:
            event["payload"].pop("image", None)
        return [e for e in events if e["seq"] > after]

    # ── approvals ────────────────────────────────────────────────────────────
    async def open_approval(self, task_id: str, timeout: int, *, hold: dict | None = None) -> tuple[str, str]:
        """Create an approval request. With `hold`, the worker announces it and waits before its next step."""
        approval_id = uuid.uuid4().hex
        expires = time.time() + timeout
        await self.redis.hset(self.key(task_id, "approvals"), approval_id, json.dumps({"expires": expires}))
        await self.redis.expire(self.key(task_id, "approvals"), TTL)
        if hold is not None:
            await self.redis.rpush(self.key(task_id, "holds"), json.dumps({"id": approval_id, "expires": expires, **hold}))
            await self.redis.expire(self.key(task_id, "holds"), TTL)
        return approval_id, datetime.fromtimestamp(expires, UTC).isoformat()

    async def next_hold(self, task_id: str) -> dict | None:
        raw = await self.redis.lpop(self.key(task_id, "holds"))
        return json.loads(raw) if raw else None

    async def decide(self, task_id: str, approval_id: str, decision: str) -> str | None:
        """First decision wins; the same decision again is fine. Returns the standing decision, or None if unknown."""
        raw = await self.redis.hget(self.key(task_id, "approvals"), approval_id)
        if raw is None:
            return None
        decisions = self.key(task_id, "decisions")
        if decision != "expired" and time.time() > json.loads(raw)["expires"]:
            decision = "expired"
        await self.redis.hsetnx(decisions, approval_id, decision)
        await self.redis.expire(decisions, TTL)
        return await self.redis.hget(decisions, approval_id)

    async def decision(self, task_id: str, approval_id: str) -> str | None:
        return await self.redis.hget(self.key(task_id, "decisions"), approval_id)

    async def set_waiting(self, task_id: str, waiting: dict) -> None:
        await self.redis.hset(self.key(task_id), "waiting", json.dumps(waiting))

    async def waiting(self, task_id: str) -> dict | None:
        """The approval request a task was parked with."""
        raw = await self.redis.hget(self.key(task_id), "waiting")
        return json.loads(raw) if raw else None

    async def undecided(self, task_id: str) -> list[str]:
        opened = await self.redis.hkeys(self.key(task_id, "approvals"))
        decided = set(await self.redis.hkeys(self.key(task_id, "decisions")))
        return [a for a in opened if a not in decided]
