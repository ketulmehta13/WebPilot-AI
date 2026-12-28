from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

from app.agents.prompts import GROUND_RULES, history_block, page_block, plan_block, records_block, task_block
from app.errors import ActionError
from app.graph.context import RunContext
from app.graph.state import RunState


class Decision(BaseModel):
    """The single next step."""

    reasoning: str = Field(description="One or two sentences: what the page shows and why this step comes next")
    action: Literal[
        "navigate", "click", "type", "select", "press_enter", "scroll_down", "scroll_up", "go_back", "wait", "extract", "finish"
    ]
    element: int | None = Field(description="Element number for click, type, select and press_enter; otherwise null")
    text: str | None = Field(description="Text to type, or the exact option to select; otherwise null")
    url: str | None = Field(description="Full URL for navigate; otherwise null")
    submit: bool = Field(description="For type: also press Enter afterwards")
    consequential: bool = Field(
        description="True if the step could buy, book, send, post, delete, accept terms, or change an account or other people's data"
    )
    description: str = Field(description="The step in a few plain words for the user, such as 'Open the pricing page'")


SYSTEM = f"""{GROUND_RULES}

You are the navigator. You see the current page and choose the single next step.

- Element numbers are valid only for the page shown now.
- Use `extract` when the page shows data the task needs. It reads the whole page, so you need not scroll first. \
Extract each page once.
- To search the web, navigate to https://duckduckgo.com/html/?q=your+query
- Do not repeat a step that did not work. Try another way.
- If the user rejected a step, do not attempt it again in any form.
- Passwords, payment details and files are never filled in. If the task cannot go on without them, finish.
- Use `finish` as soon as the success criteria are met, or when nothing more can be done. Say which in `reasoning`."""


async def navigator(ctx: RunContext, state: RunState) -> tuple[dict, str]:
    spent = budget_spent(ctx, state)
    if spent:
        return {"finish_reason": spent, "next": "verifier"}, spent

    try:
        ctx.observation = await ctx.browser.observe()
    except ActionError as error:
        failed = {"description": "Read the page", "action": "observe", "url": state["url"], "error": str(error)}
        return {"decision": failed, "next": "recovery"}, str(error)

    parts = [f"Today is {date.today().isoformat()}.", task_block(ctx), plan_block(state)]
    parts += [f"Steps so far:\n{history_block(state)}", records_block(state)]
    if state["feedback"]:
        parts.append(f"Note from the reviewer: {state['feedback']}")
    parts.append(f"{ctx.spec.policy.maxSteps - state['steps']} steps left.")
    parts.append(page_block(ctx.observation, 12_000))
    decision = await ctx.llm.ask(Decision, SYSTEM, "\n\n".join(parts))

    if decision.action == "finish" and wants_data(state):
        decision.action, decision.description = "extract", "Collect the data from this page"

    update = {"decision": decision.model_dump(), "steps": state["steps"] + 1, "url": ctx.observation.url}
    ctx.progress = max(ctx.progress, min(85, 10 + round(75 * update["steps"] / ctx.spec.policy.maxSteps)))
    if decision.action == "finish":
        update |= {"finish_reason": decision.reasoning, "next": "verifier"}
    else:
        update["next"] = "extractor" if decision.action == "extract" else "safety"
    return update, decision.description


TIME_UP = "The time limit was reached."


def wants_data(state: RunState) -> bool:
    """Smaller models sometimes finish because they can see the answer, which would leave the user's table empty."""
    extracted = any(h["outcome"].startswith("extracted") for h in state["history"])
    return bool(state["plan"]["fields"]) and not state["records"] and not extracted


def budget_spent(ctx: RunContext, state: RunState) -> str:
    if state["steps"] >= ctx.spec.policy.maxSteps:
        return "The step limit was reached."
    limit = ctx.settings.task_timeout_seconds
    if ctx.active_seconds > limit - min(90, limit * 0.1):  # leaves time to check and report what there is
        return TIME_UP
    return ""
