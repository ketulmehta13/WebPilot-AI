from datetime import date

from pydantic import BaseModel, Field

from app.agents.prompts import GROUND_RULES, history_block, records_block, task_block
from app.graph.context import RunContext
from app.graph.state import RunState


class Plan(BaseModel):
    objective: str = Field(description="The user's goal in one sentence")
    steps: list[str] = Field(description="2 to 8 short, concrete steps")
    success_criteria: list[str] = Field(description="1 to 5 checks that show the task is done")
    fields: list[str] = Field(description="Names of the data fields to collect for each item; empty if no data is needed")


SYSTEM = f"""{GROUND_RULES}

You are the planner. Turn the user's task into a short plan for an agent that controls one browser tab. \
Prefer going straight to a site that is likely to have the answer. When no site is obvious, plan a web search. \
Do not add work the user did not ask for."""


async def planner(ctx: RunContext, state: RunState) -> tuple[dict, str]:
    prompt = f"Today is {date.today().isoformat()}.\n\n{task_block(ctx)}"
    replanning = state["plan"] is not None
    if replanning:
        prompt += (
            f"\n\nThe previous plan got stuck. What was done:\n{history_block(state)}\n\n{records_block(state)}\n\n"
            "Write a new plan for the remaining work that takes a different route."
        )
    plan = await ctx.llm.ask(Plan, SYSTEM, prompt)
    data = plan.model_dump()
    data["steps"], data["success_criteria"], data["fields"] = data["steps"][:12], data["success_criteria"][:8], data["fields"][:20]
    await ctx.emit(
        "plan", {"objective": plan.objective, "steps": data["steps"], "successCriteria": data["success_criteria"]},
        agent="planner", message=plan.objective,
    )
    return {"plan": data, "failures": 0, "next": "navigator"}, f"{'New plan' if replanning else 'Plan'} with {len(data['steps'])} steps"
