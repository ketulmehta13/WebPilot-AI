from pydantic import BaseModel, Field

from app.agents.prompts import GROUND_RULES, fence, history_block, page_block, records_block, task_block
from app.graph.context import RunContext
from app.graph.state import RunState


class Report(BaseModel):
    markdown: str = Field(description="The report in Markdown")


SYSTEM = f"""{GROUND_RULES}

You are the reporter. Write the final report for the user in the language of their task.

- Open with the direct answer or result, in one to three sentences.
- Then give only the details that help. The collected records are shown to the user as a table below your report, so do not repeat them all.
- Link the pages facts came from.
- State plainly what is missing, uncertain or was not done, using the verifier's findings.
- Use only the material given. No heading for the report as a whole, and no HTML or images."""


async def reporter(ctx: RunContext, state: RunState) -> tuple[dict, str]:
    check = state["verification"]
    findings = "\n".join([check["status"], check["summary"], *check["issues"]])
    parts = [task_block(ctx), f"Steps taken:\n{history_block(state, 40)}", records_block(state), f"Verifier's findings:\n{fence(findings)}"]
    if ctx.observation:
        parts.append(f"Final page:\n{page_block(ctx.observation, 6_000)}")
    report = await ctx.llm.ask(Report, SYSTEM, "\n\n".join(parts))
    return {"report": report.markdown, "next": "end"}, "Report written"


def build_result(ctx: RunContext, state: RunState) -> dict:
    """Final result as sent to the web app. The table comes from the records themselves, not from the model."""
    columns = list(dict.fromkeys(name for r in state["records"] for name in r["fields"]))[:29]
    titles = {e["url"]: e["title"] for e in state["evidence"]}
    visited = [r["source"] for r in state["records"]] or [h["url"] for h in state["history"] if h["url"].startswith("http")]
    return {
        "report": state["report"],
        "columns": [*columns, "Source"] if columns else [],
        "rows": [[*(r["fields"].get(c, "") for c in columns), r["source"]] for r in state["records"]],
        "sources": [{"url": u, "title": titles.get(u) or u} for u in dict.fromkeys(visited)][:100],
        "verification": state["verification"],
        "usage": {
            "provider": ctx.llm.provider, "model": ctx.llm.name, "inputTokens": ctx.llm.input_tokens,
            "outputTokens": ctx.llm.output_tokens, "steps": state["steps"], "durationMs": round(ctx.active_seconds * 1000),
        },
    }
