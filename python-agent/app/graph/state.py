"""State passed between agents. JSON-serialisable, so it can be checkpointed in Redis after every step."""

from typing import TypedDict

from app.schemas import TaskSpec


class RunState(TypedDict):
    next: str  # agent to run next
    plan: dict | None  # objective, steps, success_criteria, fields
    history: list[dict]  # what was done: step, description, url, outcome
    approved: str | None  # fingerprint of a step the user approved while the task was parked; good for one use
    decision: dict | None  # action chosen by the navigator and not yet finished
    records: list[dict]  # {"fields": {name: value}, "source": url}
    evidence: list[dict]  # {"url", "title", "excerpt"} for pages data came from
    ungrounded: list[str]  # extracted values that were not found in the page text
    steps: int
    failures: int  # consecutive
    replans: int
    reviews: int
    feedback: str  # from the verifier or a replan, shown to the navigator
    finish_reason: str
    verification: dict | None
    report: str
    url: str
    input_tokens: int
    output_tokens: int
    active_seconds: float


def initial_state(spec: TaskSpec) -> RunState:
    return RunState(
        next="planner", plan=None, history=[], approved=None, decision=None, records=[], evidence=[], ungrounded=[], steps=0, failures=0,
        replans=0, reviews=0, feedback="", finish_reason="", verification=None, report="", url=spec.startUrl or "about:blank",
        input_tokens=0, output_tokens=0, active_seconds=0.0,
    )
