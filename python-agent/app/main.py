"""HTTP API of the agent engine. Every /v1 request must carry a valid signature from the web app."""

import asyncio
import logging
import os
import sys
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Path, Request
from fastapi.responses import JSONResponse
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.config import Settings, get_settings
from app.schemas import ApprovalCreate, ApprovalDecision, TaskSpec
from app.services.dispatcher import Dispatcher
from app.services.runner import Runner
from app.services.scheduler import Scheduler
from app.services.store import TERMINAL, Store
from app.services.worker import Worker
from app.scrub import protect_logs
from app.signing import verify_signature

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s", stream=sys.stdout)
logging.getLogger("httpx").setLevel(logging.WARNING)
log = logging.getLogger("webpilot")

MAX_BODY_BYTES = 128 * 1024


class BodyLimit:
    """Reads the body up to the limit before FastAPI parses it, so unsigned callers cannot fill the memory."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        body, more = b"", True
        while more:
            message = await receive()
            if message["type"] == "http.disconnect":
                return None
            body += message.get("body", b"")
            more = message.get("more_body", False)
            if len(body) > MAX_BODY_BYTES:
                return await JSONResponse({"detail": "Request body is too large."}, 413)(scope, receive, send)
        messages = iter([{"type": "http.request", "body": body, "more_body": False}])

        async def replay():
            return next(messages, None) or await receive()

        return await self.app(scope, replay, send)


def connect_redis(settings: Settings) -> Redis:
    return Redis.from_url(settings.redis_url, decode_responses=True, health_check_interval=30)


def create_app(settings: Settings | None = None, store: Store | None = None, runner: Runner | None = None) -> FastAPI:
    settings = settings or get_settings()
    protect_logs([*settings.secrets, settings.redis_url])
    store = store or Store(connect_redis(settings))
    if settings.allow_private_network:
        log.warning("ALLOW_PRIVATE_NETWORK is on: the browser can reach internal addresses. For tests only.")

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        protect_logs([*settings.secrets, settings.redis_url])  # again: uvicorn may have set up its own log since
        jobs = []
        if settings.run_worker:
            worker = Worker(store, runner or Runner(store, settings), settings.worker_concurrency)
            await worker.report()  # before the first call to the web app, which passes it on
            jobs.append(asyncio.create_task(worker.run()))
        jobs += [asyncio.create_task(Dispatcher(store, settings).run()), asyncio.create_task(Scheduler(store, settings).run())]
        for job in jobs:
            job.add_done_callback(_exit_if_crashed)
        yield
        for job in jobs:
            job.cancel()
        await asyncio.gather(*jobs, return_exceptions=True)
        await store.redis.aclose()

    app = FastAPI(title="WebPilot agent engine", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

    app.add_middleware(BodyLimit)

    async def signed(request: Request) -> None:
        body = await request.body()
        secret = settings.agent_service_secret.get_secret_value()
        if not verify_signature(secret, request.headers, request.method, request.url.path, body):
            raise HTTPException(401, "Invalid signature.")

    async def known(task_id: str = Path(pattern=r"^[a-f0-9]{24}$")) -> str:
        if not await store.redis.exists(store.key(task_id)):
            raise HTTPException(404, "Unknown task.")
        return task_id

    async def active(task_id: str = Depends(known)) -> str:
        if "final" in await store.meta(task_id):
            raise HTTPException(409, "The task has already finished.")
        return task_id

    protected = {"dependencies": [Depends(signed)]}

    @app.exception_handler(RedisError)
    async def redis_down(_: Request, error: RedisError):
        log.error("Redis error: %s", error)
        return JSONResponse({"detail": "Task store unavailable."}, 503)

    @app.get("/health")
    async def health():
        await store.redis.ping()
        return {"status": "ok"}

    @app.post("/v1/tasks", status_code=202, **protected)
    async def start(spec: TaskSpec):
        created = await store.enqueue(spec)
        return {"taskId": spec.taskId, "status": (await store.meta(spec.taskId))["status"], "created": created}

    @app.get("/v1/tasks/{task_id}", **protected)
    async def status(task_id: str = Depends(known)):
        meta = await store.meta(task_id)
        return {
            "taskId": task_id, "status": meta["status"], "lastSeq": int(meta.get("seq", 0)),
            "attempts": int(meta.get("attempts", 0)), "pauseRequested": "pause" in meta, "cancelRequested": "cancel" in meta,
        }

    @app.post("/v1/tasks/{task_id}/pause", status_code=202, **protected)
    async def pause(task_id: str = Depends(active)):
        """Takes effect before the next step; a step in progress is allowed to finish."""
        await store.set_flag(task_id, "pause")
        return {"ok": True}

    @app.post("/v1/tasks/{task_id}/resume", status_code=202, **protected)
    async def resume(task_id: str = Depends(active)):
        await store.set_flag(task_id, "pause", on=False)
        await store.unpark(task_id)
        return {"ok": True}

    @app.post("/v1/tasks/{task_id}/cancel", status_code=202, **protected)
    async def cancel(task_id: str = Depends(known)):
        if (await store.meta(task_id))["status"] not in TERMINAL:
            await store.set_flag(task_id, "cancel")
            meta = await store.meta(task_id)  # read after setting the flag, so a task being parked right now is not missed
            if meta["status"] == "queued" or "parked" in meta:  # no worker has it, so close it here
                await store.set_status(task_id, "cancelled", "Cancelled")
        return {"ok": True}

    @app.get("/v1/tasks/{task_id}/result", **protected)
    async def result(task_id: str = Depends(known)):
        data = await store.result(task_id)
        if data is None:
            raise HTTPException(404, "No result yet.")
        return data

    @app.get("/v1/tasks/{task_id}/events", **protected)
    async def events(after: int = 0, task_id: str = Depends(known)):
        return {"events": await store.events(task_id, after)}

    @app.post("/v1/tasks/{task_id}/approvals", status_code=201, **protected)
    async def request_approval(body: ApprovalCreate, task_id: str = Depends(active)):
        """Hold the task before its next step until someone approves. A rejection cancels the task."""
        approval_id, expires_at = await store.open_approval(task_id, settings.approval_timeout_seconds, hold=body.model_dump())
        return {"approvalId": approval_id, "expiresAt": expires_at}

    @app.post("/v1/tasks/{task_id}/approvals/{approval_id}", **protected)
    async def submit_approval(approval_id: str, body: ApprovalDecision, task_id: str = Depends(active)):
        standing = await store.decide(task_id, approval_id, body.decision)
        if standing is None:
            raise HTTPException(404, "Unknown approval request.")
        if standing != body.decision:
            raise HTTPException(409, f"This request was already {standing}.")
        await store.unpark(task_id)
        return {"decision": standing}

    return app


def _exit_if_crashed(job: asyncio.Task) -> None:
    if not job.cancelled() and job.exception():
        log.critical("Background job died; stopping so the host restarts the service", exc_info=job.exception())
        os._exit(1)
