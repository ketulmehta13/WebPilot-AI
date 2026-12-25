from app.errors import ActionError
from app.graph.context import RunContext
from app.graph.state import RunState
from app.tools.risk import ELEMENT_ACTIONS, assess


async def safety(ctx: RunContext, state: RunState) -> tuple[dict, str]:
    """Checks the chosen action against fixed rules and asks the user before anything consequential."""
    decision = state["decision"]
    try:
        element = ctx.observation.element(decision["element"]) if decision["action"] in ELEMENT_ACTIONS else None
    except ActionError as error:
        return {"decision": decision | {"error": str(error)}, "next": "recovery"}, str(error)

    risk = assess(decision, element, ctx.spec.policy.approvalMode)
    if risk.level == "blocked":
        await ctx.emit(
            "action", {"action": decision["action"], "outcome": "blocked", "detail": risk.reason},
            agent="safety", message=f"Blocked: {decision['description']}",
        )
        return {"decision": decision | {"error": f"Blocked by the safety rules. {risk.reason}"}, "next": "recovery"}, risk.reason
    if risk.level == "safe":
        return {"next": "executor"}, "No approval needed"

    verdict = await ctx.ask_approval(decision["action"], describe(decision, element), risk.reason)
    if verdict == "approved":
        return {"next": "executor"}, "Approved by the user"
    outcome = "The user rejected this step. Do not attempt it again." if verdict == "rejected" else (
        "Nobody approved this step in time. Do not attempt it again."
    )
    return {"history": remember(state, outcome), "decision": None, "next": "navigator"}, f"Request {verdict}"


def describe(decision: dict, element: dict) -> str:
    """Built from the real element, not from the model's own wording, so the user approves what will happen."""
    label = element["label"] or element["role"]
    text = {
        "click": f'Click "{label}"',
        "press_enter": f'Press Enter in "{label}"',
        "type": f'Type "{decision["text"]}" into "{label}"' + (" and submit" if decision["submit"] else ""),
        "select": f'Choose "{decision["text"]}" in "{label}"',
    }[decision["action"]]
    return f"{text} ({element['href']})" if element["href"] else text


def remember(state: RunState, outcome: str) -> list[dict]:
    decision = state["decision"]
    entry = {"step": state["steps"], "description": decision["description"], "url": state["url"], "outcome": outcome}
    return [*state["history"], entry]
