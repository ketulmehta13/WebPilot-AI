import re

from pydantic import BaseModel, Field

from app.agents.prompts import GROUND_RULES, fence, plan_block, task_block
from app.agents.safety import remember
from app.graph.context import RunContext
from app.graph.state import RunState

MAX_RECORDS = 500


class Value(BaseModel):
    name: str = Field(description="Field name")
    value: str = Field(description="Value exactly as shown on the page; empty if the page does not show it")


class Record(BaseModel):
    values: list[Value]


class Extraction(BaseModel):
    records: list[Record] = Field(description="One record per item. Empty if the page has no relevant data")
    note: str = Field(description="One short sentence about what was found or is missing")


SYSTEM = f"""{GROUND_RULES}

You are the extractor. Read one page and copy out the data the task needs. \
Copy values as the page writes them; do not convert, round, complete or guess. \
Use the requested field names for every record. Skip advertisements and unrelated items. \
For a link, use its full URL from the list of links."""


async def extractor(ctx: RunContext, state: RunState) -> tuple[dict, str]:
    page = ctx.observation
    links = "\n".join(f"{text}: {href}" for text, href in page.links)
    fields = ", ".join(state["plan"]["fields"]) or "choose names that fit the task"
    prompt = (
        f"{task_block(ctx)}\n\n{plan_block(state)}\n\nFields: {fields}\n\nPage URL: {page.url}\n"
        + fence(f"Title: {page.title}\n\n{page.text}\n\nLinks:\n{links}")
    )
    found = await ctx.llm.ask(Extraction, SYSTEM, prompt)

    known = {_key(r["fields"]) for r in state["records"]}
    source = _squash(f"{page.title} {page.text} {links}")
    added, ungrounded = [], []
    for record in found.records:
        fields_ = {v.name.strip()[:100]: v.value.strip()[:2000] for v in record.values if v.name.strip()}
        if not any(fields_.values()) or _key(fields_) in known:
            continue
        known.add(_key(fields_))
        added.append({"fields": fields_, "source": page.url})
        ungrounded += [f"{k}: {v}"[:200] for k, v in fields_.items() if v and _squash(v) not in source]

    records = [*state["records"], *added][:MAX_RECORDS]
    update = {
        "records": records, "decision": None, "next": "navigator",
        "ungrounded": [*state["ungrounded"], *ungrounded][:30],
        "history": remember(state, f"extracted {len(added)} new records. {found.note}"),
    }
    if added:
        update["evidence"] = [*state["evidence"], {"url": page.url, "title": page.title, "excerpt": page.text[:3_000]}][-10:]
    message = f"Collected {len(added)} new {'record' if len(added) == 1 else 'records'}"
    await ctx.emit("extraction", {"added": len(added), "total": len(records)}, agent="extractor", message=message)
    return update, message


def _squash(text: str) -> str:
    return re.sub(r"\s+", "", text).casefold()


def _key(fields: dict) -> tuple:
    return tuple(sorted((k.casefold(), _squash(v)) for k, v in fields.items() if v))
