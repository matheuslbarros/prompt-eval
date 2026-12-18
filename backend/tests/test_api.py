from fastapi.testclient import TestClient

from tests.conftest import FakeLLM

TEMPLATE = "Write a JSON summary about the topic.\n<topic>{topic}</topic>"


def _create_prompt(client: TestClient, project_id: int, template: str = TEMPLATE, **extra) -> dict:
    response = client.post(f"/api/projects/{project_id}/prompts", json={"template": template, **extra})
    assert response.status_code == 201, response.text
    return response.json()


def test_project_crud(client: TestClient, project: dict) -> None:
    pid = project["id"]
    assert client.get("/api/projects").json()[0]["id"] == pid

    updated = client.patch(f"/api/projects/{pid}", json={"extra_criteria": "Must be valid JSON"}).json()
    assert updated["extra_criteria"] == "Must be valid JSON"

    assert client.delete(f"/api/projects/{pid}").status_code == 204
    assert client.get(f"/api/projects/{pid}").status_code == 404


def test_rejects_invalid_input_names(client: TestClient) -> None:
    response = client.post(
        "/api/projects", json={"name": "x", "task_description": "y", "inputs_spec": {"bad name": "z"}}
    )
    assert response.status_code == 422


def test_prompt_versions_increment(client: TestClient, project: dict) -> None:
    first = _create_prompt(client, project["id"])
    second = _create_prompt(client, project["id"], label="clearer")
    assert (first["version"], second["version"]) == (1, 2)


def test_generate_dataset_keeps_only_declared_inputs(client: TestClient, project: dict) -> None:
    response = client.post(f"/api/projects/{project['id']}/test-cases/generate", json={"num_cases": 3})
    assert response.status_code == 200, response.text
    body = response.json()
    assert len(body["created"]) == 3
    assert body["created"][0]["prompt_inputs"] == {"topic": "cats"}
    assert body["errors"] == []


def test_import_notebook_dataset(client: TestClient, project: dict) -> None:
    dataset = [
        {"scenario": "s", "prompt_inputs": {"topic": "dogs"}, "solution_criteria": ["c"], "task_description": "ignored"}
    ]
    response = client.post(f"/api/projects/{project['id']}/test-cases/import", json=dataset)
    assert response.status_code == 201
    assert response.json()[0]["prompt_inputs"] == {"topic": "dogs"}


def test_run_eval_combines_model_and_syntax_scores(client: TestClient, project: dict, fake_llm: FakeLLM) -> None:
    pid = project["id"]
    client.post(f"/api/projects/{pid}/test-cases/generate", json={"num_cases": 2})
    prompt = _create_prompt(client, pid)

    fake_llm.task_output = '{"summary": "cats"}'  # valid JSON -> syntax 10, model 8 -> 9
    run = client.post(f"/api/projects/{pid}/runs", json={"prompt_version_id": prompt["id"]})
    assert run.status_code == 202, run.text

    detail = client.get(f"/api/projects/{pid}/runs/{run.json()['id']}").json()
    assert detail["status"] == "completed"
    assert detail["average_score"] == 9
    assert detail["pass_rate"] == 100
    assert {r["syntax_score"] for r in detail["results"]} == {10}
    assert "<topic>cats</topic>" in detail["results"][0]["rendered_prompt"]


def test_compare_runs(client: TestClient, project: dict, fake_llm: FakeLLM) -> None:
    pid = project["id"]
    client.post(f"/api/projects/{pid}/test-cases/generate", json={"num_cases": 2})
    v1 = _create_prompt(client, pid)
    v2 = _create_prompt(client, pid)

    fake_llm.task_output = "not json"  # syntax 0 -> (8 + 0) / 2 = 4
    run1 = client.post(f"/api/projects/{pid}/runs", json={"prompt_version_id": v1["id"]}).json()
    fake_llm.task_output = '{"ok": 1}'
    run2 = client.post(f"/api/projects/{pid}/runs", json={"prompt_version_id": v2["id"]}).json()

    body = client.get(f"/api/projects/{pid}/runs/compare", params={"run_ids": [run1["id"], run2["id"]]}).json()
    assert [r["average_score"] for r in body["runs"]] == [4, 9]
    assert len(body["rows"]) == 2
    assert body["rows"][0]["scores"] == {str(run1["id"]): 4, str(run2["id"]): 9}

    best = client.get(f"/api/projects/{pid}").json()["best_score"]
    assert best == 9


def test_run_requires_dataset(client: TestClient, project: dict) -> None:
    prompt = _create_prompt(client, project["id"])
    response = client.post(f"/api/projects/{project['id']}/runs", json={"prompt_version_id": prompt["id"]})
    assert response.status_code == 400


def test_failed_case_is_recorded_not_fatal(client: TestClient, project: dict, fake_llm: FakeLLM) -> None:
    pid = project["id"]
    client.post(
        f"/api/projects/{pid}/test-cases/import", json=[{"prompt_inputs": {"topic": "x"}, "solution_criteria": []}]
    )
    prompt = _create_prompt(client, pid)
    fake_llm.grade_score = "not-a-number"  # type: ignore[assignment]

    run = client.post(f"/api/projects/{pid}/runs", json={"prompt_version_id": prompt["id"]}).json()
    detail = client.get(f"/api/projects/{pid}/runs/{run['id']}").json()
    assert detail["status"] == "completed"
    assert detail["results"][0]["error"]
    assert detail["average_score"] == 0


def test_prefill_and_stop_sequences_are_sent(client: TestClient, project: dict, fake_llm: FakeLLM) -> None:
    pid = project["id"]
    response = client.post(
        f"/api/projects/{pid}/prompts/playground",
        json={
            "prompt": {"template": TEMPLATE, "prefill": "```json", "stop_sequences": ["```"]},
            "prompt_inputs": {"topic": "owls"},
        },
    )
    assert response.status_code == 200
    request = fake_llm.requests[-1]
    assert request.messages[-1] == {"role": "assistant", "content": "```json"}
    assert request.stop_sequences == ["```"]
    assert response.json()["output"] == '{"ok": true}'


def test_lint_and_review_endpoints(client: TestClient, project: dict) -> None:
    pid = project["id"]
    lint = client.post(f"/api/projects/{pid}/lint", json={"template": TEMPLATE}).json()
    assert {c["id"] for c in lint["checks"]} >= {"clear_direct", "xml_tags"}

    review = client.post(f"/api/projects/{pid}/review", json={"template": TEMPLATE}).json()
    assert review["improved_template"] == "Write about {topic}"
