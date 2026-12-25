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
from app.services.store import TERMINAL, Store
from app.services.worker import Worker
from app.signing import verify_signature

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s", stream=sys.stdout)
logging.getLogger("httpx").setLevel(logging.WARNING)
log = logging.getLogger("webpilot")

MAX_BODY_BYTES = 128 * 1024


def connect_redis(settings: Settings) -> Redis:
    return Redis.from_url(settings.redis_url, decode_responses=True, health_check_interval=30)


def create_app(settings: Settings | None = None, store: Store | None = None, runner: Runner | None = None) -> FastAPI:
    settings = settings or get_settings()
    store = store or Store(connect_redis(settings))
    if settings.allow_private_network:
        log.warning("ALLOW_PRIVATE_NETWORK is on: the browser can reach internal addresses. For tests only.")

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        jobs = [asyncio.create_task(Dispatcher(store, settings).run())]
        if settings.run_worker:
            worker = Worker(store, runner or Runner(store, settings), settings.worker_concurrency)
            jobs.append(asyncio.create_task(worker.run()))
        for job in jobs:
            job.add_done_callback(_exit_if_crashed)
        yield
        for job in jobs:
            job.cancel()
        await asyncio.gather(*jobs, return_exceptions=True)
        await store.redis.aclose()

    app = FastAPI(title="WebPilot agent engine", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

    async def signed(request: Request) -> None:
        body = await request.body()
        if len(body) > MAX_BODY_BYTES:
            raise HTTPException(413, "Request body is too large.")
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
        return {"ok": True}

    @app.post("/v1/tasks/{task_id}/cancel", status_code=202, **protected)
    async def cancel(task_id: str = Depends(known)):
        meta = await store.meta(task_id)
        if meta["status"] not in TERMINAL:
            await store.set_flag(task_id, "cancel")
            if meta["status"] == "queued":  # no worker has it yet, so close it here
                await store.set_status(task_id, "cancelled", "Cancelled before it started")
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
        return {"decision": standing}

    return app


def _exit_if_crashed(job: asyncio.Task) -> None:
    if not job.cancelled() and job.exception():
        log.critical("Background job died; stopping so the host restarts the service", exc_info=job.exception())
        os._exit(1)
