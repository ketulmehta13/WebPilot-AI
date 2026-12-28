"""Everything an agent can use while a task runs: browser, model, events and the user's controls."""

import asyncio
import time
from contextlib import asynccontextmanager
from datetime import UTC, datetime

from app.browser.session import BrowserSession, Observation
from app.config import Settings
from app.errors import TaskCancelled, TaskFailed, TaskParked
from app.schemas import TaskSpec
from app.services.llm import LLM
from app.services.store import Store

POLL_SECONDS = 0.5


def minutes(seconds: int) -> str:
    return f"{seconds // 60} minutes" if seconds >= 120 else f"{seconds} seconds"


class RunContext:
    def __init__(self, spec: TaskSpec, store: Store, settings: Settings, llm: LLM, browser: BrowserSession):
        self.spec, self.store, self.settings, self.llm, self.browser = spec, store, settings, llm, browser
        self.task_id = spec.taskId
        self.observation: Observation | None = None
        self.progress = 0
        self._active_before = 0.0
        self._resumed_at = time.monotonic()
        self._stopped_at: float | None = None
        self.step_started = 0.0  # on the same clock
        self.state: dict | None = None  # as of the last finished step
        llm.say = self._ai_waits

    # ── time budget: waiting for a person does not count ─────────────────────
    def restore_clock(self, active_seconds: float) -> None:
        self._active_before, self._resumed_at = active_seconds, time.monotonic()

    @property
    def active_seconds(self) -> float:
        if self._stopped_at is not None:
            return self._stopped_at
        return self._active_before + time.monotonic() - self._resumed_at

    @asynccontextmanager
    async def _clock_stopped(self):
        self._stopped_at = self.active_seconds
        try:
            yield
        finally:
            self.restore_clock(self._stopped_at)
            self._stopped_at = None

    def overdue(self) -> TaskFailed | None:
        """The hard limits. Agents stop by themselves a bit earlier, see `budget_spent`; this catches what hangs."""
        limit, step = self.settings.task_timeout_seconds, self.settings.step_timeout_seconds
        if self.active_seconds > limit:
            return TaskFailed("TIME_LIMIT", f"The task was stopped because it took longer than {minutes(limit)}.")
        if self.active_seconds - self.step_started > step:
            return TaskFailed("STEP_TIME_LIMIT", f"The task was stopped because one step took longer than {minutes(step)}. The website may be very slow.")
        return None

    # ── events ───────────────────────────────────────────────────────────────
    async def emit(self, type_: str, payload: dict, *, agent: str | None = None, message: str = "") -> None:
        url = self.observation.url if self.observation and self.observation.url != "about:blank" else None
        await self.store.emit(
            self.task_id, type_, payload, agent=agent, message=message, url=url, progress=self.progress or None
        )

    async def _ai_waits(self, message: str) -> None:
        await self.emit("action", {"action": "wait", "outcome": "ok", "detail": ""}, message=message)

    # ── controls ─────────────────────────────────────────────────────────────
    async def checkpoint(self, *, may_pause: bool) -> None:
        """Called between steps: honours pause, cancel and approvals requested through the API."""
        await self._raise_if_cancelled()
        while hold := await self.store.next_hold(self.task_id):
            decision = await self.wait_for_approval(
                hold["id"], hold["expires"], "continue", hold["description"], hold["reason"], fingerprint=None
            )
            if decision != "approved":
                raise TaskCancelled
        if may_pause and (await self.store.meta(self.task_id)).get("pause"):
            await self.store.set_status(self.task_id, "paused", "Paused")
            hold_until = time.monotonic() + self.settings.pause_hold_seconds
            async with self._clock_stopped():
                while (await self.store.meta(self.task_id)).get("pause"):
                    await self._raise_if_cancelled()
                    if time.monotonic() > hold_until:
                        raise TaskParked
                    await asyncio.sleep(POLL_SECONDS)
            await self.store.set_status(self.task_id, "running", "Resumed")

    async def ask_approval(self, action: str, description: str, reason: str, fingerprint: str) -> str:
        approval_id, _ = await self.store.open_approval(self.task_id, self.settings.approval_timeout_seconds)
        expires = time.time() + self.settings.approval_timeout_seconds
        return await self.wait_for_approval(approval_id, expires, action, description, reason, fingerprint)

    async def wait_for_approval(
        self, approval_id: str, expires: float, action: str, description: str, reason: str, fingerprint: str | None
    ) -> str:
        """Waits with the browser open for a while, then parks the task. `fingerprint` is None for holds set through the API."""
        await self.emit(
            "approval.requested",
            {
                "approvalId": approval_id, "action": action, "description": description, "reason": reason,
                "expiresAt": datetime.fromtimestamp(expires, UTC).isoformat(),
            },
            agent="safety", message=f"Needs your approval: {description}",
        )
        await self.store.set_status(self.task_id, "awaiting_approval", "Waiting for your approval")
        hold_until = time.monotonic() + self.settings.approval_hold_seconds
        async with self._clock_stopped():
            while not (decision := await self.store.decision(self.task_id, approval_id)):
                await self._raise_if_cancelled()
                if time.time() > expires:
                    decision = await self.store.decide(self.task_id, approval_id, "expired")
                    break
                if time.monotonic() > hold_until:
                    await self.store.set_waiting(self.task_id, {"id": approval_id, "expires": expires, "fingerprint": fingerprint})
                    raise TaskParked
                await asyncio.sleep(POLL_SECONDS)
        await self.emit(
            "approval.resolved", {"approvalId": approval_id, "decision": decision}, agent="safety", message=f"Request {decision}"
        )
        await self.store.set_status(self.task_id, "running", "Continuing")
        return decision

    async def _raise_if_cancelled(self) -> None:
        if (await self.store.meta(self.task_id)).get("cancel"):
            raise TaskCancelled
