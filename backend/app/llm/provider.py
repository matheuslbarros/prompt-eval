from app.config import Settings, get_settings
from app.llm.client import AnthropicClient, LLMClient, OpenAIClient

_client: LLMClient | None = None


def build_llm_client(settings: Settings) -> LLMClient:
    if settings.llm_provider == "openai":
        return OpenAIClient(settings.openai_api_key, settings.openai_base_url)
    return AnthropicClient(settings.anthropic_api_key)


def get_llm_client() -> LLMClient:
    """FastAPI dependency. Tests override it with a fake client."""
    global _client
    if _client is None:
        _client = build_llm_client(get_settings())
    return _client
