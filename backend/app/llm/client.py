import json
import re
from dataclasses import dataclass, field
from typing import Any, Protocol

from anthropic import Anthropic
from openai import BadRequestError, OpenAI


@dataclass
class ChatRequest:
    model: str
    messages: list[dict[str, str]]
    system: str = ""
    # Sent to OpenAI only; Anthropic's SDK 2.x no longer accepts sampling parameters
    temperature: float | None = None
    max_tokens: int = 1000
    stop_sequences: list[str] = field(default_factory=list)


class LLMClient(Protocol):
    def chat(self, request: ChatRequest) -> str: ...


class AnthropicClient:
    def __init__(self, api_key: str) -> None:
        self._api_key = api_key
        self._client: Anthropic | None = None

    def chat(self, request: ChatRequest) -> str:
        if self._client is None:
            if not self._api_key:
                raise RuntimeError("ANTHROPIC_API_KEY is not set in backend/.env")
            self._client = Anthropic(api_key=self._api_key)

        params: dict[str, Any] = {
            "model": request.model,
            "max_tokens": request.max_tokens,
            "messages": request.messages,
        }
        if request.system:
            params["system"] = request.system
        if request.stop_sequences:
            params["stop_sequences"] = request.stop_sequences

        message = self._client.messages.create(**params)
        return "".join(block.text for block in message.content if block.type == "text")


# Passed explicitly: an empty OPENAI_BASE_URL env var (e.g. from docker env_file) would
# otherwise override the SDK default with "" and every call fails with a connection error
DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1"


class OpenAIClient:
    """Chat Completions client; also works with OpenAI-compatible endpoints via base_url."""

    _MAX_RETRIES = 4

    def __init__(self, api_key: str, base_url: str = "") -> None:
        self._api_key = api_key
        self._base_url = base_url
        self._client: OpenAI | None = None

    def _get_client(self) -> OpenAI:
        if self._client is None:
            if not self._api_key and not self._base_url:
                raise RuntimeError("OPENAI_API_KEY is not set in backend/.env")
            # Local OpenAI-compatible servers often don't need a key, but the SDK requires one
            self._client = OpenAI(api_key=self._api_key or "unused", base_url=self._base_url or DEFAULT_OPENAI_BASE_URL)
        return self._client

    def chat(self, request: ChatRequest) -> str:
        messages = list(request.messages)
        system = request.system
        # OpenAI can't continue a partial assistant turn, so emulate prefill with an instruction
        prefill = ""
        if messages and messages[-1]["role"] == "assistant":
            prefill = messages.pop()["content"]
            system = f"{system}\n\nBegin your response with exactly: {prefill}".strip()

        params: dict[str, Any] = {
            "model": request.model,
            "messages": ([{"role": "system", "content": system}] if system else []) + messages,
            "max_completion_tokens": request.max_tokens,
        }
        if request.temperature is not None:
            params["temperature"] = request.temperature
        if request.stop_sequences:
            params["stop"] = request.stop_sequences

        response = self._create_with_fallbacks(params)
        choice = response.choices[0]
        text = choice.message.content or ""
        if not text and choice.finish_reason == "length":
            raise ValueError("The model used all its tokens before answering. Raise max tokens for reasoning models.")

        # Match Anthropic semantics: the reply continues after the prefill
        stripped = text.lstrip()
        if prefill and stripped.startswith(prefill):
            return stripped[len(prefill) :]
        return text

    def _create_with_fallbacks(self, params: dict[str, Any]) -> Any:
        """Retry without parameters a model rejects (e.g. GPT-5 reasoning models reject temperature and stop)."""
        for _ in range(self._MAX_RETRIES):
            try:
                return self._get_client().chat.completions.create(**params)
            except BadRequestError as error:
                if not _drop_unsupported_param(params, error):
                    raise
        return self._get_client().chat.completions.create(**params)


def _drop_unsupported_param(params: dict[str, Any], error: BadRequestError) -> bool:
    rejected = getattr(error, "param", None) or ""
    message = str(error)

    def mentions(name: str) -> bool:
        return rejected == name or f"'{name}'" in message

    if "max_completion_tokens" in params and mentions("max_completion_tokens"):
        params["max_tokens"] = params.pop("max_completion_tokens")
        return True
    for name in ("temperature", "stop"):
        if name in params and mentions(name):
            del params[name]
            return True
    return False


def build_messages(user_text: str, prefill: str = "") -> list[dict[str, str]]:
    messages = [{"role": "user", "content": user_text}]
    if prefill:
        messages.append({"role": "assistant", "content": prefill})
    return messages


_FENCE_PATTERN = re.compile(r"```(?:json)?\s*(.*?)```", re.DOTALL)


def parse_json_response(text: str) -> Any:
    """Parse JSON from a model reply that may be raw, fenced, or wrapped in prose.

    The course uses assistant prefill + stop sequences for this. Prefill is not
    supported by every model, so we ask for a fenced block and parse defensively.
    """
    candidates = [text.strip()]
    candidates += [match.strip() for match in _FENCE_PATTERN.findall(text)]

    for start_char, end_char in (("{", "}"), ("[", "]")):
        start, end = text.find(start_char), text.rfind(end_char)
        if start != -1 and end > start:
            candidates.append(text[start : end + 1])

    for candidate in candidates:
        try:
            return json.loads(candidate)
        except json.JSONDecodeError:
            continue
    raise ValueError(f"Model did not return valid JSON: {text[:300]}")
