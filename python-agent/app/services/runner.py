"""Runs one task from its last checkpoint to a final status."""

import asyncio
import logging
from urllib.parse import urlsplit

from app.agents.executor import send_screenshot
from app.agents.navigator import TIME_UP
from app.agents.reporter import build_result
from app.agents.safety import REFUSED
from app.browser.policy import NetworkPolicy
from app.browser.session import BrowserSession
from app.config import Settings
from app.errors import ActionError, BrowserCrashed, TaskCancelled, TaskFailed, TaskParked
from app.graph.build import build_graph
from app.graph.context import RunContext, minutes
from app.graph.state import RunState, initial_state
from app.schemas import TaskSpec
from app.services.llm import LLM, build_model
from app.services.store import Store

log = logging.getLogger("webpilot.runner")

INTERRUPTED = "The browser or the engine restarted during this step. It may or may not have taken effect; check before repeating it."
REDO = (
    "The user approved this step, but it has NOT been carried out: the page was reloaded while waiting. "
    "Fill in again whatever the reload cleared, exactly as before, then choose this same step again."
)

MAX_BROWSER_RESTARTS = 2
START_PAGE = "Open the start page"


class Runner:
    def __init__(self, store: Store, settings: Settings, model_factory=build_model):
        self.store, self.settings, self.model_factory = store, settings, model_factory

    async def run(self, spec: TaskSpec) -> bool:
        """Runs to a terminal status, or returns True if the task was parked to wait for the user."""
        task_id = spec.taskId
        ctx = None

        def started(context: RunContext) -> None:
            nonlocal ctx
            ctx = context

        async def stop_reason() -> Exception:
            while not (await self.store.meta(task_id)).get("cancel"):
                if ctx and (late := ctx.overdue()):
                    return late
                await asyncio.sleep(0.5)
            return TaskCancelled()

        work, watch = asyncio.create_task(self._work(spec, started)), asyncio.create_task(stop_reason())
        try:
            # Watching separately stops even a step that is stuck in a slow page or model call.
            await asyncio.wait({work, watch}, return_when=asyncio.FIRST_COMPLETED)
            if not work.done():
                raise await watch
            await work
        except TaskParked:
            return True
        except TaskCancelled:
            work.cancel()
            await asyncio.gather(work, return_exceptions=True)
            await self.store.set_status(task_id, "cancelled", "Cancelled")
        except TaskFailed as error:
            work.cancel()
            await asyncio.gather(work, return_exceptions=True)
            if ctx:
                await self._save_partial(ctx, error)
            await self.store.set_status(task_id, "failed", error.message, {"code": error.code, "message": error.message})
        except Exception:
            log.exception("Task %s crashed", task_id)
            message = "Something went wrong on our side while working on this task. Try it again."
            await self.store.set_status(task_id, "failed", message, {"code": "INTERNAL", "message": message})
        finally:
            for t in (work, watch):
                t.cancel()
            await asyncio.gather(work, watch, return_exceptions=True)
        return False

    async def _save_partial(self, ctx: RunContext, error: TaskFailed) -> None:
        """A task that ends early keeps the records it has already collected."""
        if not ctx.state or not ctx.state["records"] or ctx.state["report"]:
            return
        check = {"status": "partial", "summary": error.message, "issues": ["The task ended early, so records may be missing."]}
        report = f"**This task ended early.** {error.message}\n\nThe table shows what was collected until then. It was not checked."
        result = build_result(ctx, {**ctx.state, "report": report, "verification": check})
        await self.store.save_result(ctx.task_id, result)
        await ctx.emit("result", result, agent="reporter", message="Kept what was collected so far")

    async def _work(self, spec: TaskSpec, started) -> None:
        store, task_id = self.store, spec.taskId
        saved = await store.load_state(task_id)
        await store.set_status(task_id, "running", "Picking up where it stopped" if saved else "Started")

        llm = LLM(*self.model_factory(self.settings, spec.policy.provider))
        policy = NetworkPolicy(spec.policy.allowedDomains, spec.policy.blockedDomains, self.settings.allow_private_network)
        ctx = RunContext(spec, store, self.settings, llm, BrowserSession(self.settings, policy))
        for restarts in range(MAX_BROWSER_RESTARTS + 1):
            state = await self._restore(ctx, saved) if saved else initial_state(spec)
            ctx.state, ctx.step_started = state, ctx.active_seconds
            started(ctx)
            try:
                return await self._browse(ctx, state)
            except BrowserCrashed:
                log.warning("Browser crashed in task %s", task_id)
                again = restarts < MAX_BROWSER_RESTARTS
                message = "The browser crashed. Going on in a new one" if again else "The browser crashed again"
                await ctx.emit("error", {"code": "BROWSER_CRASHED", "detail": "", "recoverable": again}, message=message)
                await ctx.emit("session.closed", {"sessionId": ctx.browser.id}, message="Browser closed")
            saved = await store.load_state(task_id)
            if saved:
                saved["active_seconds"] = ctx.active_seconds  # the time before the crash counts, or a crash could stretch the limit
            ctx.browser, ctx.observation = BrowserSession(self.settings, policy), None
        raise TaskFailed("BROWSER_CRASHED", "The browser crashed several times during this task. The website may be too heavy. Try again, or use another website.")

    async def _browse(self, ctx: RunContext, state: RunState) -> None:
        try:
            await ctx.browser.start()
            site = urlsplit(state["url"]).hostname
            await ctx.emit("session.started", {"sessionId": ctx.browser.id}, message=f"Browser started. Opening {site}" if site else "Browser started")
            await self._open(ctx, state)
            final = await build_graph(ctx).ainvoke(state, {"recursion_limit": 20 + 6 * (ctx.spec.policy.maxSteps + 10)})
            await self._finish(ctx, final)
        except TaskParked:
            await ctx.emit("session.closed", {"sessionId": ctx.browser.id}, message="Browser closed while waiting for you")
            raise
        finally:
            await ctx.browser.stop()

    async def _restore(self, ctx: RunContext, state: RunState) -> RunState:
        ctx.llm.input_tokens, ctx.llm.output_tokens = state["input_tokens"], state["output_tokens"]
        ctx.restore_clock(state["active_seconds"])
        outcome, waiting = INTERRUPTED, await self.store.waiting(ctx.task_id)
        if waiting:
            verdict = await self.store.decide(ctx.task_id, waiting["id"], "expired")  # keeps the user's answer if there is one
            await ctx.emit(
                "approval.resolved", {"approvalId": waiting["id"], "decision": verdict}, agent="safety", message=f"Request {verdict}"
            )
            if waiting["fingerprint"] is None and verdict != "approved":
                raise TaskCancelled
            if waiting["fingerprint"]:
                outcome = REDO if verdict == "approved" else REFUSED[verdict]
                state = {**state, "approved": waiting["fingerprint"] if verdict == "approved" else None}
        for approval_id in await self.store.undecided(ctx.task_id):
            await self.store.decide(ctx.task_id, approval_id, "expired")
            await ctx.emit("approval.resolved", {"approvalId": approval_id, "decision": "expired"}, message="Request expired")
        if state["next"] in ("safety", "executor", "extractor", "recovery"):
            # These refer to a page that no longer exists. The step may already have happened, so never replay it blindly.
            decision = state["decision"]
            entry = {"step": state["steps"], "description": decision["description"], "url": state["url"], "outcome": outcome}
            state = {**state, "history": [*state["history"], entry], "decision": None, "next": "navigator"}
        if waiting:
            await self.store.save_state(ctx.task_id, state)  # first, so a crash in between cannot lose the answer
            await self.store.set_flag(ctx.task_id, "waiting", on=False)
        return state

    async def _open(self, ctx: RunContext, state: RunState) -> None:
        if state["url"] == "about:blank":
            return
        try:
            with ctx.browser.watch():
                await ctx.browser.goto(state["url"])
                ctx.observation = await ctx.browser.observe()
                await send_screenshot(ctx)
        except ActionError as error:
            await ctx.emit(
                "error", {"code": "START_PAGE", "detail": str(error), "recoverable": True}, message="The start page did not open",
            )
            entry = {"step": state["steps"], "description": START_PAGE, "url": state["url"], "outcome": f"failed: {error}"}
            state["history"] = [*state["history"], entry]

    async def _finish(self, ctx: RunContext, state: RunState) -> None:
        result = build_result(ctx, state)
        await self.store.save_result(ctx.task_id, result)
        await ctx.emit("result", result, agent="reporter", message="Report ready")
        await ctx.emit("session.closed", {"sessionId": ctx.browser.id}, message="Browser closed")
        check = state["verification"]
        if state["finish_reason"] == TIME_UP and check["status"] != "passed":
            limit = minutes(self.settings.task_timeout_seconds)
            error = {"code": "TIME_LIMIT", "message": f"The time limit of {limit} was reached before the task was finished. The report shows what was done until then."}
            await self.store.set_status(ctx.task_id, "failed", "Stopped at the time limit", error)
        elif check["status"] == "failed":
            opening = next((h["outcome"] for h in state["history"] if h["description"] == START_PAGE), "").removeprefix("failed: ")
            message = f"The start page did not open: {opening} {check['summary']}" if opening and not state["records"] else check["summary"]
            error = {"code": "NOT_ACHIEVED", "message": message}
            await self.store.set_status(ctx.task_id, "failed", "The task could not be completed", error)
        else:
            await self.store.set_status(ctx.task_id, "completed", "Finished")
