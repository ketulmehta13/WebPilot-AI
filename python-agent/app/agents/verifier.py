from typing import Literal

from pydantic import BaseModel, Field

from app.agents.navigator import budget_spent
from app.agents.prompts import GROUND_RULES, fence, history_block, page_block, plan_block, records_block, task_block
from app.graph.context import RunContext
from app.graph.state import RunState

MAX_REVIEWS = 2


class Verdict(BaseModel):
    status: Literal["passed", "partial", "failed"] = Field(
        description="passed: every criterion met. partial: useful but incomplete result. failed: the task was not achieved"
    )
    summary: str = Field(description="One or two sentences explaining the verdict to the user")
    issues: list[str] = Field(description="Specific gaps or doubts; empty if none")
    more_work: str = Field(description="What the navigator should still do in the browser; empty if nothing would help")


SYSTEM = f"""{GROUND_RULES}

You are the verifier. Judge the result independently, against the evidence, not against the navigator's claims. \
Check each success criterion. Compare extracted values with the page excerpts. An answer that nothing on a page supports is not verified. \
If something is missing and more browsing could realistically get it, say what in `more_work`. \
Do not ask for steps the user rejected or that need a login."""


async def verifier(ctx: RunContext, state: RunState) -> tuple[dict, str]:
    evidence = "\n\n".join(f"{e['url']}\n{e['title']}\n{e['excerpt']}" for e in state["evidence"])
    parts = [
        task_block(ctx), plan_block(state), f"The navigator stopped because: {fence(state['finish_reason'])}",
        f"Steps taken:\n{history_block(state, 40)}", records_block(state),
        f"Excerpts of the pages the data came from:\n{fence(evidence or 'none')}",
    ]
    if state["ungrounded"]:
        parts.append("An automatic check did not find these values in the page text:\n" + fence("\n".join(state["ungrounded"])))
    if ctx.observation:
        parts.append(f"The browser currently shows:\n{page_block(ctx.observation, 4_000)}")
    verdict = await ctx.llm.ask(Verdict, SYSTEM, "\n\n".join(parts))

    result = {"status": verdict.status, "summary": verdict.summary, "issues": verdict.issues[:20]}
    update = {"verification": result, "reviews": state["reviews"] + 1}
    retry = verdict.status != "passed" and verdict.more_work and update["reviews"] < MAX_REVIEWS and not budget_spent(ctx, state)
    if retry and state["replans"] == 0:
        update |= {"feedback": verdict.more_work, "next": "navigator"}
        return update, "More work needed"
    update["next"] = "reporter"
    ctx.progress = 90
    await ctx.emit("verification", result, agent="verifier", message=verdict.summary)
    return update, f"Verification: {verdict.status}"
