from fastapi import APIRouter, BackgroundTasks, HTTPException, Query

from app.models import EvalRun
from app.repositories.repos import PromptRepository, RunRepository, TestCaseRepository
from app.routers.deps import LLMDep, ProjectDep, SessionDep, SettingsDep
from app.schemas import CompareResponse, CompareRow, ResultRead, RunCreate, RunDetail, RunRead
from app.services.eval_service import create_run, execute_run
from app.services.project_service import to_run_read

router = APIRouter(prefix="/api/projects/{project_id}/runs", tags=["runs"])


def _get_run(session: SessionDep, project_id: int, run_id: int) -> EvalRun:
    run = RunRepository(session).get(run_id)
    if run is None or run.project_id != project_id:
        raise HTTPException(status_code=404, detail="Run not found")
    return run


@router.get("", response_model=list[RunRead])
def list_runs(project: ProjectDep, session: SessionDep) -> list[RunRead]:
    return [to_run_read(session, run) for run in RunRepository(session).list(project.id)]  # type: ignore[arg-type]


@router.post("", response_model=RunRead, status_code=202)
def start_run(
    payload: RunCreate,
    project: ProjectDep,
    session: SessionDep,
    client: LLMDep,
    settings: SettingsDep,
    background: BackgroundTasks,
) -> RunRead:
    prompt = PromptRepository(session).get(payload.prompt_version_id)
    if prompt is None or prompt.project_id != project.id:
        raise HTTPException(status_code=404, detail="Prompt version not found")
    total = len(TestCaseRepository(session).list(project.id))  # type: ignore[arg-type]
    if total == 0:
        raise HTTPException(status_code=400, detail="The dataset is empty. Add or generate test cases first.")

    run = create_run(session, project, prompt, total, settings)
    background.add_task(execute_run, run.id, client, settings)  # type: ignore[arg-type]
    return to_run_read(session, run)


@router.get("/compare", response_model=CompareResponse)
def compare_runs(project: ProjectDep, session: SessionDep, run_ids: list[int] = Query(...)) -> CompareResponse:
    repo = RunRepository(session)
    runs = [_get_run(session, project.id, run_id) for run_id in run_ids]  # type: ignore[arg-type]

    rows: dict[str, CompareRow] = {}
    for run in runs:
        for result in repo.results(run.id):  # type: ignore[arg-type]
            snapshot = result.test_case_snapshot
            key = str(result.test_case_id or f"snapshot:{snapshot.get('id')}")
            row = rows.setdefault(
                key,
                CompareRow(test_case_id=result.test_case_id, scenario=snapshot.get("scenario", ""), scores={}),
            )
            row.scores[run.id] = result.score  # type: ignore[index]

    return CompareResponse(runs=[to_run_read(session, run) for run in runs], rows=list(rows.values()))


@router.get("/{run_id}", response_model=RunDetail)
def get_run(run_id: int, project: ProjectDep, session: SessionDep) -> RunDetail:
    run = _get_run(session, project.id, run_id)  # type: ignore[arg-type]
    results = [ResultRead.model_validate(r) for r in RunRepository(session).results(run_id)]
    return RunDetail(**to_run_read(session, run).model_dump(), results=results)


@router.delete("/{run_id}", status_code=204)
def delete_run(run_id: int, project: ProjectDep, session: SessionDep) -> None:
    RunRepository(session).delete(_get_run(session, project.id, run_id))  # type: ignore[arg-type]
