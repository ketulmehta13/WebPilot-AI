"""LangGraph orchestration. Each agent names its successor in state["next"].

planner -> navigator -> safety -> executor -> navigator ... -> verifier -> reporter
             |  ^          |          |
             v  |          +-> recovery <-+   (back to navigator, to planner, or on to verifier)
          extractor
"""

import time
import uuid
from contextlib import nullcontext

from langgraph.graph import END, START, StateGraph

from app.agents.executor import executor
from app.agents.extractor import extractor
from app.agents.navigator import navigator
from app.agents.planner import planner
from app.agents.recovery import recovery
from app.agents.reporter import reporter
from app.agents.safety import safety
from app.agents.verifier import verifier
from app.errors import TaskParked
from app.graph.context import RunContext
from app.graph.state import RunState

USES_BROWSER = {"navigator", "safety", "executor", "extractor"}

ROUTES = {
    "planner": (planner, ["navigator"]),
    "navigator": (navigator, ["safety", "extractor", "verifier", "recovery"]),
    "safety": (safety, ["executor", "navigator", "recovery"]),
    "executor": (executor, ["navigator", "recovery"]),
    "extractor": (extractor, ["navigator"]),
    "recovery": (recovery, ["navigator", "planner", "verifier"]),
    "verifier": (verifier, ["reporter", "navigator"]),
    "reporter": (reporter, ["end"]),
}


def build_graph(ctx: RunContext):
    graph = StateGraph(RunState)
    for name, (agent, targets) in ROUTES.items():
        graph.add_node(name, _instrument(ctx, name, agent))
        graph.add_conditional_edges(name, _next, {t: END if t == "end" else t for t in targets})
    # A resumed task starts at whichever agent was due next.
    graph.add_conditional_edges(START, _next, {name: name for name in ROUTES} | {"end": END})
    return graph.compile()


def _next(state: RunState) -> str:
    return state["next"]


def _instrument(ctx: RunContext, name: str, agent):
    """Adds user controls before each agent, events around it, and a checkpoint after it."""

    async def node(state: RunState) -> dict:
        # Never pause between choosing a step and carrying it out: a parked task comes back to a freshly loaded page.
        await ctx.checkpoint(may_pause=name in ("planner", "navigator", "verifier", "reporter"))
        ctx.step_started = ctx.active_seconds
        execution_id, started = uuid.uuid4().hex, time.monotonic()
        tokens_in, tokens_out = ctx.llm.input_tokens, ctx.llm.output_tokens
        await ctx.emit("agent.started", {"executionId": execution_id}, agent=name)

        async def done(status: str, summary: str) -> None:
            await ctx.emit(
                "agent.completed",
                {
                    "executionId": execution_id, "status": status, "summary": summary,
                    "durationMs": round((time.monotonic() - started) * 1000),
                    "inputTokens": ctx.llm.input_tokens - tokens_in, "outputTokens": ctx.llm.output_tokens - tokens_out,
                },
                agent=name, message=summary,
            )

        try:
            with ctx.browser.watch() if name in USES_BROWSER else nullcontext():
                update, summary = await agent(ctx, state)
        except TaskParked:
            await done("succeeded", "Waiting for your approval")
            raise
        except Exception as error:
            await done("failed", type(error).__name__)
            raise
        await done("succeeded", summary)
        update |= {
            "input_tokens": ctx.llm.input_tokens, "output_tokens": ctx.llm.output_tokens, "active_seconds": ctx.active_seconds,
        }
        ctx.state = {**state, **update}
        await ctx.store.save_state(ctx.task_id, ctx.state)
        return update

    return node
