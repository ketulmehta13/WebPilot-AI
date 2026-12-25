from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr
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
    worker_concurrency: int = Field(default=2, ge=1, le=20)
    task_timeout_seconds: int = Field(default=900, ge=30)
    approval_timeout_seconds: int = Field(default=86_400, ge=5, le=172_800)  # below the 3 days Redis keeps a task
    approval_hold_seconds: int = Field(default=120, ge=0)
    pause_hold_seconds: int = Field(default=120, ge=0)
    browser_headless: bool = True
    browser_sandbox: Literal["auto", "true", "false"] = "auto"

    # Tests drive a site on 127.0.0.1. Never enable this in a deployment: it turns off SSRF protection.
    allow_private_network: bool = False


@lru_cache
def get_settings() -> Settings:
    return Settings()
