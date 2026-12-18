from types import SimpleNamespace
from typing import Any

import pytest
from openai import BadRequestError

from app.config import Settings
from app.llm.client import AnthropicClient, ChatRequest, OpenAIClient
from app.llm.provider import build_llm_client


def _bad_request(message: str, param: str | None = None) -> BadRequestError:
    error = BadRequestError.__new__(BadRequestError)
    Exception.__init__(error, message)
    error.param = param
    return error


class FakeCompletions:
    def __init__(self, reject: list[str], content: str = "hello", finish_reason: str = "stop") -> None:
        self.reject = reject
        self.calls: list[dict[str, Any]] = []
        self.content = content
        self.finish_reason = finish_reason

    def create(self, **params: Any) -> Any:
        self.calls.append(dict(params))
        for name in self.reject:
            if name in params:
                raise _bad_request(f"Unsupported parameter: '{name}' is not supported with this model.", name)
        message = SimpleNamespace(content=self.content)
        return SimpleNamespace(choices=[SimpleNamespace(message=message, finish_reason=self.finish_reason)])


def _openai_with(completions: FakeCompletions) -> OpenAIClient:
    client = OpenAIClient("sk-test")
    client._client = SimpleNamespace(chat=SimpleNamespace(completions=completions))  # type: ignore[assignment]
    return client


def test_openai_drops_params_the_model_rejects() -> None:
    completions = FakeCompletions(reject=["temperature", "stop"])
    request = ChatRequest(
        model="gpt-5-mini", messages=[{"role": "user", "content": "hi"}], temperature=0.0, stop_sequences=["```"]
    )
    assert _openai_with(completions).chat(request) == "hello"
    final = completions.calls[-1]
    assert "temperature" not in final and "stop" not in final
    assert final["max_completion_tokens"] == 1000


def test_openai_falls_back_to_max_tokens_for_older_endpoints() -> None:
    completions = FakeCompletions(reject=["max_completion_tokens"])
    _openai_with(completions).chat(ChatRequest(model="m", messages=[{"role": "user", "content": "hi"}]))
    assert completions.calls[-1]["max_tokens"] == 1000


def test_openai_sends_system_and_emulates_prefill() -> None:
    completions = FakeCompletions(reject=[], content='```json\n{"a": 1}')
    request = ChatRequest(
        model="m",
        system="Be terse.",
        messages=[{"role": "user", "content": "hi"}, {"role": "assistant", "content": "```json"}],
    )
    output = _openai_with(completions).chat(request)
    sent = completions.calls[-1]["messages"]
    assert sent[0]["role"] == "system" and "Begin your response with exactly: ```json" in sent[0]["content"]
    assert sent[-1] == {"role": "user", "content": "hi"}
    assert output == '\n{"a": 1}'


def test_openai_reports_token_exhaustion() -> None:
    completions = FakeCompletions(reject=[], content="", finish_reason="length")
    with pytest.raises(ValueError, match="max tokens"):
        _openai_with(completions).chat(ChatRequest(model="m", messages=[{"role": "user", "content": "hi"}]))


def test_anthropic_never_sends_temperature() -> None:
    sent: dict[str, Any] = {}

    def create(**params: Any) -> Any:
        sent.update(params)
        return SimpleNamespace(content=[SimpleNamespace(type="text", text="ok")])

    client = AnthropicClient("sk-ant-test")
    client._client = SimpleNamespace(messages=SimpleNamespace(create=create))  # type: ignore[assignment]
    assert client.chat(ChatRequest(model="m", messages=[{"role": "user", "content": "hi"}], temperature=0.0)) == "ok"
    assert "temperature" not in sent


def test_missing_key_gives_a_clear_error() -> None:
    with pytest.raises(RuntimeError, match="OPENAI_API_KEY"):
        OpenAIClient("").chat(ChatRequest(model="m", messages=[{"role": "user", "content": "hi"}]))


def test_provider_selection_and_default_models() -> None:
    openai_settings = Settings(_env_file=None, llm_provider="openai", openai_api_key="k")  # type: ignore[call-arg]
    assert isinstance(build_llm_client(openai_settings), OpenAIClient)
    assert openai_settings.resolved_grader_model == "gpt-5-mini"
    assert openai_settings.api_key_configured

    anthropic_settings = Settings(_env_file=None, grader_model="claude-sonnet-4-5")  # type: ignore[call-arg]
    assert isinstance(build_llm_client(anthropic_settings), AnthropicClient)
    assert anthropic_settings.resolved_grader_model == "claude-sonnet-4-5"
    assert anthropic_settings.resolved_default_model == "claude-haiku-4-5"


def test_blank_base_url_env_var_does_not_break_the_default(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENAI_BASE_URL", "")
    client = OpenAIClient("sk-test")._get_client()
    assert str(client.base_url).rstrip("/") == "https://api.openai.com/v1"
