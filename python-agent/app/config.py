from functools import lru_cache
from typing import Literal

from pydantic import AliasChoices, Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

Provider = Literal["anthropic", "gemini", "openai"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", env_ignore_empty=True)

    agent_service_secret: SecretStr = Field(min_length=32)
    web_app_url: str = "http://localhost:3000"
    redis_url: str = "redis://localhost:6379/0"

    default_provider: Provider = "anthropic"
    anthropic_api_key: SecretStr | None = None
    gemini_api_key: SecretStr | None = None
    openai_api_key: SecretStr | None = None
    anthropic_model: str = "claude-opus-5-6"
    gemini_model: str = "gemini-3.5-flash-lite"
    openai_model: str = "gpt-6.2-sol"

    run_worker: bool = True
    # WORKER_CONCURRENCY is the older name of the same setting.
    worker_concurrency: int = Field(default=2, ge=1, le=20, validation_alias=AliasChoices("max_concurrent_tasks", "worker_concurrency"))
    task_timeout_seconds: int = Field(default=900, ge=30)
    step_timeout_seconds: int = Field(default=180, ge=30)
    approval_timeout_seconds: int = Field(default=86_400, ge=5, le=172_800)  # below the 3 days Redis keeps a task
    approval_hold_seconds: int = Field(default=120, ge=0)
    pause_hold_seconds: int = Field(default=120, ge=0)
    browser_headless: bool = True
    browser_sandbox: Literal["auto", "true", "false"] = "auto"

    # Tests drive a site on 127.0.0.1. Never enable this in a deployment: it turns off SSRF protection.
    allow_private_network: bool = False

    @field_validator("*", mode="before")
    @classmethod
    def _without_line_breaks(cls, value):
        """Values pasted into a host's settings page often end with a line break."""
        return value.strip() if isinstance(value, str) else value

    @property
    def secrets(self) -> list[str]:
        keys = (self.agent_service_secret, self.anthropic_api_key, self.gemini_api_key, self.openai_api_key)
        return [k.get_secret_value() for k in keys if k]

    @property
    def provider_ready(self) -> str | None:
        """The default AI provider, if it has a key."""
        return self.default_provider if getattr(self, f"{self.default_provider}_api_key") else None


@lru_cache
def get_settings() -> Settings:
    return Settings()
