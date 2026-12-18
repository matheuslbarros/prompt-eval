import concurrent.futures
import time
from statistics import mean
from typing import Any

from sqlmodel import Session, select

from app.config import Settings
from app.db import get_engine
from app.llm.client import ChatRequest, LLMClient, build_messages
from app.models import EvalResult, EvalRun, Project, PromptVersion, RunStatus, TestCase, utc_now
from app.repositories.repos import RunRepository
from app.services.grading_service import grade_output
from app.services.templating import render


def run_prompt(
    client: LLMClient, prompt: PromptVersion, prompt_inputs: dict[str, Any], default_model: str
) -> tuple[str, str]:
    """Render the template with one test case's inputs and get the model's answer.

    Returns (rendered_prompt, output).
    """
    rendered = render(prompt.template, prompt_inputs)
    system = render(prompt.system_prompt, prompt_inputs) if prompt.system_prompt else ""
    response = client.chat(
        ChatRequest(
            model=prompt.model or default_model,
            system=system,
            messages=build_messages(rendered, prompt.prefill),
            temperature=prompt.temperature,
            max_tokens=prompt.max_tokens,
            stop_sequences=prompt.stop_sequences,
        )
    )
    # A fence prefill (```json) only frames the answer; any other prefill is part of it
    is_fence = prompt.prefill.strip().startswith("```")
    output = response if (not prompt.prefill or is_fence) else prompt.prefill + response
    return rendered, output.strip()


def _snapshot(test_case: TestCase) -> dict[str, Any]:
    return {
        "id": test_case.id,
        "scenario": test_case.scenario,
        "prompt_inputs": test_case.prompt_inputs,
        "solution_criteria": test_case.solution_criteria,
    }


def run_test_case(
    client: LLMClient,
    settings: Settings,
    run_id: int,
    project: Project,
    prompt: PromptVersion,
    test_case: TestCase,
    grader_model: str,
) -> EvalResult:
    started = time.perf_counter()
    snapshot = _snapshot(test_case)
    result = EvalResult(run_id=run_id, test_case_id=test_case.id, test_case_snapshot=snapshot)
    try:
        result.rendered_prompt, result.output = run_prompt(
            client, prompt, test_case.prompt_inputs, settings.resolved_default_model
        )
        grade = grade_output(
            client,
            grader_model,
            project.task_description,
            snapshot,
            result.output,
            project.extra_criteria,
            project.output_format,
        )
        result.model_score = grade.model_score
        result.syntax_score = grade.syntax_score
        result.score = grade.score
        result.reasoning = grade.reasoning
        result.strengths = grade.strengths
        result.weaknesses = grade.weaknesses
    except Exception as error:  # record and keep going; a failed case scores 0
        result.error = f"{type(error).__name__}: {error}"
        result.score = 0
    result.duration_ms = int((time.perf_counter() - started) * 1000)
    return result


def create_run(session: Session, project: Project, prompt: PromptVersion, total: int, settings: Settings) -> EvalRun:
    run = EvalRun(
        project_id=project.id,  # type: ignore[arg-type]
        prompt_version_id=prompt.id,  # type: ignore[arg-type]
        model=prompt.model or settings.resolved_default_model,
        grader_model=settings.resolved_grader_model,
        total=total,
    )
    return RunRepository(session).save(run)


def execute_run(run_id: int, client: LLMClient, settings: Settings) -> None:
    """Background job: run every test case, grade it, persist progress as it goes."""
    # expire_on_commit=False keeps loaded objects usable after progress commits
    with Session(get_engine(), expire_on_commit=False) as session:
        repo = RunRepository(session)
        run = repo.get(run_id)
        if run is None:
            return
        project = session.get(Project, run.project_id)
        prompt = session.get(PromptVersion, run.prompt_version_id)
        test_cases = list(session.exec(select(TestCase).where(TestCase.project_id == run.project_id)).all())
        if project is None or prompt is None:
            run.status, run.error = RunStatus.failed, "Project or prompt was deleted"
            repo.save(run)
            return

        run.status, run.total = RunStatus.running, len(test_cases)
        repo.save(run)
        # Detach copies for worker threads; sessions aren't thread-safe
        session.expunge(project)
        session.expunge(prompt)
        for test_case in test_cases:
            session.expunge(test_case)

        scores: list[float] = []
        try:
            with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, settings.max_concurrent_tasks)) as executor:
                futures = [
                    executor.submit(run_test_case, client, settings, run_id, project, prompt, tc, run.grader_model)
                    for tc in test_cases
                ]
                for future in concurrent.futures.as_completed(futures):
                    result = future.result()
                    repo.add_result(result)
                    scores.append(result.score)
                    run.completed = len(scores)
                    repo.save(run)

            run.average_score = round(mean(scores), 2) if scores else None
            run.pass_rate = (
                round(100 * sum(s >= settings.pass_threshold for s in scores) / len(scores), 1) if scores else None
            )
            run.status = RunStatus.completed
        except Exception as error:
            run.status, run.error = RunStatus.failed, f"{type(error).__name__}: {error}"
        run.finished_at = utc_now()
        repo.save(run)


def fail_interrupted_runs(session: Session) -> None:
    """Runs left pending/running by a server restart can never finish."""
    stale = session.exec(select(EvalRun).where(EvalRun.status.in_([RunStatus.pending, RunStatus.running]))).all()  # type: ignore[attr-defined]
    for run in stale:
        run.status, run.error, run.finished_at = RunStatus.failed, "Interrupted by server restart", utc_now()
        session.add(run)
    session.commit()
