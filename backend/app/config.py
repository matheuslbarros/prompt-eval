from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

Provider = Literal["anthropic", "openai"]

DEFAULT_MODELS: dict[Provider, str] = {
    "anthropic": "claude-haiku-4-5",
    "openai": "gpt-5-mini",
}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    llm_provider: Provider = "anthropic"
    anthropic_api_key: str = ""
    openai_api_key: str = ""
    # Optional: any OpenAI-compatible endpoint (Azure, OpenRouter, Ollama, ...)
    openai_base_url: str = ""

    # Blank = the provider's default model
    default_model: str = ""
    generator_model: str = ""
    grader_model: str = ""

    max_concurrent_tasks: int = 3
    pass_threshold: float = 7.0
    database_url: str = "sqlite:///./prompt_eval.db"
    cors_origins: str = "http://localhost:5173"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def api_key_configured(self) -> bool:
        key = self.openai_api_key if self.llm_provider == "openai" else self.anthropic_api_key
        return bool(key) or (self.llm_provider == "openai" and bool(self.openai_base_url))

    def _model(self, value: str) -> str:
        return value or DEFAULT_MODELS[self.llm_provider]

    @property
    def resolved_default_model(self) -> str:
        return self._model(self.default_model)

    @property
    def resolved_generator_model(self) -> str:
        return self._model(self.generator_model)

    @property
    def resolved_grader_model(self) -> str:
        return self._model(self.grader_model)


@lru_cache
def get_settings() -> Settings:
    return Settings()
