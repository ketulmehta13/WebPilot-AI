import hashlib
import json

from app.errors import ActionError
from app.graph.context import RunContext
from app.graph.state import RunState
from app.tools.risk import ELEMENT_ACTIONS, assess, assess_navigation

REFUSED = {
    "rejected": "The user rejected this step. Do not attempt it again.",
    "expired": "Nobody approved this step in time. Do not attempt it again.",
}


async def safety(ctx: RunContext, state: RunState) -> tuple[dict, str]:
    """Checks the chosen action against fixed rules and asks the user before anything consequential."""
    decision = state["decision"]
    try:
        element = ctx.observation.element(decision["element"]) if decision["action"] in ELEMENT_ACTIONS else None
        if decision["action"] == "navigate":
            ctx.browser.policy.check_page(decision["url"] or "")  # never ask the user about a site that is refused anyway
    except ActionError as error:
        return {"decision": decision | {"error": str(error)}, "next": "recovery"}, str(error)

    if decision["action"] == "navigate":
        links = {href for _, href in ctx.observation.links} | {e["href"] for e in ctx.observation.elements if e["href"]}
        user_text = f"{ctx.spec.prompt} {ctx.spec.startUrl or ''}"
        risk = assess_navigation(decision["url"] or "", links, user_text, ctx.spec.policy.allowedDomains)
    else:
        risk = assess(decision, element, ctx.spec.policy.approvalMode)
    if risk.level == "blocked":
        await ctx.emit(
            "action", {"action": decision["action"], "outcome": "blocked", "detail": risk.reason},
            agent="safety", message=f"Blocked: {decision['description']}",
        )
        return {"decision": decision | {"error": f"Blocked by the safety rules. {risk.reason}"}, "next": "recovery"}, risk.reason
    if risk.level == "safe":
        return {"next": "executor"}, "No approval needed"

    exact = fingerprint(ctx, decision, element)
    if state.get("approved") == exact:
        return {"approved": None, "next": "executor"}, "Approved by the user"
    verdict = await ctx.ask_approval(decision["action"], describe(decision, element), risk.reason, exact)
    if verdict == "approved":
        try:
            return {"decision": await recheck(ctx, decision, element), "next": "executor"}, "Approved by the user"
        except ActionError as error:
            return {"decision": decision | {"error": str(error)}, "next": "recovery"}, str(error)
    return {"history": remember(state, REFUSED[verdict]), "decision": None, "next": "navigator"}, f"Request {verdict}"


async def recheck(ctx: RunContext, decision: dict, element: dict | None) -> dict:
    """The page had time to change while we waited. Approval counts only for exactly the element the user saw."""
    if element is None:
        return decision
    url, ctx.observation = ctx.observation.url, await ctx.browser.observe()

    matches = [e["ref"] for e in ctx.observation.elements if identity(e) == identity(element)]
    if ctx.observation.url != url or not matches:
        raise ActionError("The page changed while waiting for approval, so the approved step was not carried out.")
    return decision | {"element": element["ref"] if element["ref"] in matches else matches[0]}


def identity(e: dict) -> dict:
    return {k: v for k, v in e.items() if k not in ("ref", "inView", "value", "options")}


def fingerprint(ctx: RunContext, decision: dict, element: dict | None) -> str:
    """The step together with all the user could see when approving it. A parked task reloads its page, so prices, texts
    or filled-in fields may differ afterwards; the approval then no longer applies and the user is asked again."""
    if element is None:
        facts = [decision["action"], decision["url"]]
    else:
        page = ctx.observation
        facts = [decision["action"], decision["text"], decision["submit"], identity(element), page.url, page.text, page.filled]
    return hashlib.sha256(json.dumps(facts, sort_keys=True).encode()).hexdigest()


def describe(decision: dict, element: dict | None) -> str:
    """Built from the real element, not from the model's own wording, so the user approves what will happen."""
    if element is None:
        return f"Open {decision['url']}"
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
