import json
import threading
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel, create_engine

from app import db
from app.llm.client import ChatRequest
from app.llm.provider import get_llm_client
from app.services.dataset_service import CASE_SYSTEM, IDEAS_SYSTEM


class FakeLLM:
    """Routes each request to a canned reply based on what kind of call it is."""

    def __init__(self) -> None:
        self.requests: list[ChatRequest] = []
        self.task_output = '{"ok": true}'
        self.grade_score = 8
        self._lock = threading.Lock()

    def chat(self, request: ChatRequest) -> str:
        with self._lock:
            self.requests.append(request)
        content = request.messages[0]["content"]

        if request.system == IDEAS_SYSTEM:
            return '```json\n["idea one", "idea two", "idea three"]\n```'
        if request.system == CASE_SYSTEM:
            return json.dumps(
                {"prompt_inputs": {"topic": "cats", "extra": "x"}, "solution_criteria": ["Mentions cats"]}
            )
        if "EXTREME RIGOR" in content:
            return (
                "Here is my evaluation:\n```json\n"
                + json.dumps({"strengths": ["s"], "weaknesses": ["w"], "reasoning": "fine", "score": self.grade_score})
                + "\n```"
            )
        if "Review the prompt template" in content:
            return json.dumps({"summary": "ok", "suggestions": [], "improved_template": "Write about {topic}"})
        return self.task_output


@pytest.fixture
def fake_llm() -> FakeLLM:
    return FakeLLM()


@pytest.fixture
def client(fake_llm: FakeLLM) -> Iterator[TestClient]:
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    db.set_engine(engine)
    SQLModel.metadata.create_all(engine)

    from app.main import app

    app.dependency_overrides[get_llm_client] = lambda: fake_llm
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture
def project(client: TestClient) -> dict:
    response = client.post(
        "/api/projects",
        json={
            "name": "Topic writer",
            "task_description": "Write a short JSON summary about a topic",
            "inputs_spec": {"topic": "The topic to write about"},
            "output_format": "json",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()
