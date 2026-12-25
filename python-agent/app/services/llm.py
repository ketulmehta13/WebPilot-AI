"""One structured-output call for every provider."""

import logging
from typing import TypeVar

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel

from app.config import Settings
from app.errors import TaskFailed

log = logging.getLogger("webpilot.llm")
T = TypeVar("T", bound=BaseModel)


def build_model(settings: Settings, provider: str) -> tuple[BaseChatModel, str, str]:
    """Returns (chat model, provider, model name). Imports are local so unused providers cost nothing."""
    provider = settings.default_provider if provider == "default" else provider
    key = getattr(settings, f"{provider}_api_key")
    name = getattr(settings, f"{provider}_model")
    if key is None:
        raise TaskFailed("LLM_NOT_CONFIGURED", f"The agent engine has no API key for {provider}.")
    if provider == "anthropic":
        from langchain_anthropic import ChatAnthropic

        # max_tokens includes thinking, so it is well above the size of any answer we ask for.
        model = ChatAnthropic(model=name, api_key=key, max_tokens=16_000, timeout=180, max_retries=3)
    elif provider == "gemini":
        from langchain_google_genai import ChatGoogleGenerativeAI

        model = ChatGoogleGenerativeAI(model=name, api_key=key, timeout=180, max_retries=3)
    else:
        from langchain_openai import ChatOpenAI

        model = ChatOpenAI(model=name, api_key=key, timeout=180, max_retries=3)
    return model, provider, name


class LLM:
    def __init__(self, model: BaseChatModel, provider: str, name: str):
        self.model, self.provider, self.name = model, provider, name
        self.input_tokens = 0
        self.output_tokens = 0

    async def ask(self, schema: type[T], system: str, prompt: str) -> T:
        # Schema-constrained output rather than a forced tool call, which current Claude models reject.
        runnable = self.model.with_structured_output(schema, method="json_schema", include_raw=True)
        messages = [SystemMessage(system), HumanMessage(prompt)]
        for attempt in range(2):
            try:
                reply = await runnable.ainvoke(messages)
            except Exception as error:  # each provider has its own exception hierarchy
                log.error("%s call failed: %s: %s", self.provider, type(error).__name__, error)
                raise TaskFailed("LLM_ERROR", f"The AI provider ({self.provider}) returned an error.") from error
            raw = reply["raw"]
            if usage := getattr(raw, "usage_metadata", None):
                self.input_tokens += usage["input_tokens"]
                self.output_tokens += usage["output_tokens"]
            if raw.response_metadata.get("stop_reason") == "refusal":
                raise TaskFailed("LLM_REFUSED", "The AI model declined to work on this task.")
            if reply["parsed"] is not None:
                return reply["parsed"]
            log.warning("Unusable %s output on attempt %d: %s", schema.__name__, attempt + 1, reply["parsing_error"])
        raise TaskFailed("LLM_BAD_OUTPUT", "The AI model did not return a usable answer.")
