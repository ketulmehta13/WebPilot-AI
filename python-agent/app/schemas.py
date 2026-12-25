"""Request bodies accepted from the web app."""

from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

TaskId = Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{24}$")]
Domain = Annotated[str, StringConstraints(max_length=253, to_lower=True)]


class Policy(BaseModel):
    allowedDomains: list[Domain] = Field(default=[], max_length=50)
    blockedDomains: list[Domain] = Field(default=[], max_length=50)
    approvalMode: Literal["consequential", "every_action"] = "consequential"
    provider: Literal["default", "anthropic", "gemini", "openai"] = "default"
    maxSteps: int = Field(default=30, ge=1, le=60)


class TaskSpec(BaseModel):
    taskId: TaskId
    prompt: str = Field(min_length=1, max_length=4000)
    startUrl: str | None = Field(default=None, max_length=2000)
    policy: Policy = Policy()
    memories: list[Annotated[str, StringConstraints(max_length=500)]] = Field(default=[], max_length=50)


class ApprovalCreate(BaseModel):
    description: str = Field(min_length=1, max_length=1000)
    reason: str = Field(default="", max_length=500)


class ApprovalDecision(BaseModel):
    decision: Literal["approved", "rejected"]
