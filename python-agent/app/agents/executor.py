import logging

from playwright.async_api import Error

from app.agents.safety import remember
from app.errors import ActionError
from app.graph.context import RunContext
from app.graph.state import RunState
from app.tools.actions import perform
from app.tools.risk import ELEMENT_ACTIONS

log = logging.getLogger("webpilot.executor")


async def executor(ctx: RunContext, state: RunState) -> tuple[dict, str]:
    decision = state["decision"]
    before = ctx.observation
    try:
        element = before.element(decision["element"]) if decision["action"] in ELEMENT_ACTIONS else None
        await perform(ctx.browser, decision, element)
        ctx.observation = await ctx.browser.observe()
    except ActionError as error:
        await ctx.emit(
            "action", {"action": decision["action"], "outcome": "error", "detail": str(error)},
            agent="executor", message=decision["description"],
        )
        return {"decision": decision | {"error": str(error)}, "next": "recovery"}, str(error)

    await ctx.emit(
        "action", {"action": decision["action"], "outcome": "ok", "detail": decision["reasoning"]},
        agent="executor", message=decision["description"],
    )
    await send_screenshot(ctx)
    after = ctx.observation
    changed = (after.url, after.text, after.scroll) != (before.url, before.text, before.scroll)
    outcome = f"done, now at {after.url}" if changed else "done, but the page looks the same"
    return {"history": remember(state, outcome), "decision": None, "failures": 0, "url": after.url, "next": "navigator"}, outcome


async def send_screenshot(ctx: RunContext) -> None:
    try:
        image = await ctx.browser.screenshot()
    except Error as error:  # a missing picture should not fail the step
        log.warning("Screenshot failed: %s", error.message.split("\n")[0])
        return
    await ctx.emit(
        "screenshot", {"sessionId": ctx.browser.id, "title": ctx.observation.title, "mime": "image/jpeg", "image": image},
        agent="executor", message=ctx.observation.title,
    )
