"""One structured-output call for every provider."""

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable
from typing import TypeVar

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel

from app.config import Settings
from app.errors import TaskFailed

log = logging.getLogger("webpilot.llm")
T = TypeVar("T", bound=BaseModel)

ANSWER_SECONDS = {"gemini": 45}  # its small models answer within seconds
ANSWER_SECONDS_DEFAULT = 120
SLOW_SECONDS = 20
# Seconds to wait before each further try. Free limits count per minute, so they need more patience than an overload.
RETRIES = {"limit": (5, 15, 40), "overloaded": (2, 6), "unreachable": (2, 6), "silent": (1,)}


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
        model = ChatAnthropic(model=name, api_key=key, max_tokens=16_000, timeout=ANSWER_SECONDS_DEFAULT, max_retries=0)
    elif provider == "gemini":
        from langchain_google_genai import ChatGoogleGenerativeAI

        # 1 means a single try. 0 would mean the default of Google's SDK, which is to try several times.
        model = ChatGoogleGenerativeAI(model=name, api_key=key, timeout=ANSWER_SECONDS["gemini"], max_retries=1)
    else:
        from langchain_openai import ChatOpenAI

        model = ChatOpenAI(model=name, api_key=key, timeout=ANSWER_SECONDS_DEFAULT, max_retries=0)
    return model, provider, name


def classify(error: BaseException) -> str:
    """What went wrong, whichever provider's exceptions it is wrapped in."""
    status, cause, kinds, text = None, error, "", ""
    while cause is not None and not isinstance(status, int):
        status = getattr(cause, "status_code", None) or getattr(cause, "code", None)
        kinds += type(cause).__name__
        text += str(cause)
        cause = cause.__cause__
    if status in (401, 403) or (status == 400 and ("API key" in text or "API_KEY" in text)):
        return "bad_key"
    if status == 429:
        return "limit"
    if status == 404:
        return "no_model"
    if isinstance(status, int):
        return "overloaded" if status >= 500 else "other"
    if "Connect" in kinds:  # ConnectError, ConnectTimeout, APIConnectionError
        return "unreachable"
    return "silent" if "Timeout" in kinds else "other"


def explain(kind: str, provider: str) -> str:
    """For the user. The provider's own text stays in the log: it can contain account details."""
    ours = "This has to be fixed on our side, your task is fine."
    return {
        "bad_key": f"The AI service ({provider}) did not accept WebPilot's API key. {ours}",
        "no_model": f"The AI model that WebPilot is set up to use is not available at {provider}. {ours}",
        "limit": f"The AI limit ({provider}) is used up for now. Try again in a few minutes.",
        "overloaded": f"The AI service ({provider}) is overloaded. Try again in a few minutes.",
        "unreachable": f"The AI service ({provider}) could not be reached. Try again in a few minutes.",
        "silent": f"The AI service ({provider}) did not answer in time. Try again in a few minutes.",
    }.get(kind, f"The AI service ({provider}) returned an error. Try again in a few minutes.")


class LLM:
    def __init__(self, model: BaseChatModel, provider: str, name: str):
        self.model, self.provider, self.name = model, provider, name
        self.input_tokens = 0
        self.output_tokens = 0
        self.say: Callable[[str], Awaitable[None]] | None = None  # tells the user why it takes long

    async def ask(self, schema: type[T], system: str, prompt: str) -> T:
        # Schema-constrained output rather than a forced tool call, which current Claude models reject.
        runnable = self.model.with_structured_output(schema, method="json_schema", include_raw=True)
        messages = [SystemMessage(system), HumanMessage(prompt)]
        for attempt in range(2):
            reply = await self._call(runnable, messages)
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

    async def _call(self, runnable, messages: list) -> dict:
        """Tries again where that can help. The clients' own retries are off: they would hide how long it takes."""
        tries: dict[str, int] = {}
        while True:
            slow = asyncio.create_task(self._say_after(SLOW_SECONDS, "The AI is slow to answer. Still waiting"))
            started = time.monotonic()
            try:
                async with asyncio.timeout(ANSWER_SECONDS.get(self.provider, ANSWER_SECONDS_DEFAULT)):
                    return await runnable.ainvoke(messages)
            except Exception as error:  # each provider has its own exception hierarchy
                kind = classify(error)
                log.error("%s call failed after %.0f s (%s): %s: %s", self.provider, time.monotonic() - started, kind, type(error).__name__, error)
                waits, used = RETRIES.get(kind, ()), tries.get(kind, 0)
                if used >= len(waits):
                    raise TaskFailed("LLM_ERROR", explain(kind, self.provider)) from error
                tries[kind] = used + 1
            finally:
                slow.cancel()
            if kind == "limit":
                await self._say_after(0, "The AI limit is reached. Trying again in a moment")
            await asyncio.sleep(waits[used])

    async def _say_after(self, seconds: float, message: str) -> None:
        await asyncio.sleep(seconds)
        if self.say:
            await self.say(message)
