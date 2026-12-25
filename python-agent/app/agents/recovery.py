from app.agents.safety import remember
from app.graph.context import RunContext
from app.graph.state import RunState

FAILURES_BEFORE_REPLAN = 3
MAX_REPLANS = 2


async def recovery(ctx: RunContext, state: RunState) -> tuple[dict, str]:
    """Decides how to go on after a failed step: try another way, make a new plan, or stop."""
    error = state["decision"]["error"]
    failures = state["failures"] + 1
    update = {"history": remember(state, f"failed: {error}"), "decision": None, "failures": failures}

    if failures < FAILURES_BEFORE_REPLAN:
        update["next"], summary = "navigator", "Trying another way"
    elif state["replans"] < MAX_REPLANS:
        update |= {"next": "planner", "replans": state["replans"] + 1}
        summary = "Making a new plan"
    else:
        update |= {"next": "verifier", "finish_reason": f"Stopped after repeated problems. Last one: {error}"}
        summary = "Stopping after repeated problems"
    await ctx.emit(
        "error", {"code": "STEP_FAILED", "detail": error, "recoverable": update["next"] != "verifier"}, agent="recovery", message=summary,
    )
    return update, summary
