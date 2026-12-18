from fastapi import APIRouter, HTTPException

from app.models import TestCase
from app.repositories.repos import TestCaseRepository
from app.routers.deps import LLMDep, ProjectDep, SessionDep, SettingsDep, llm_error
from app.schemas import (
    GenerateDatasetRequest,
    GenerateDatasetResponse,
    TestCaseCreate,
    TestCaseRead,
)
from app.services.dataset_service import generate_dataset

router = APIRouter(prefix="/api/projects/{project_id}/test-cases", tags=["test cases"])


def _get_case(session: SessionDep, project_id: int, test_case_id: int) -> TestCase:
    test_case = TestCaseRepository(session).get(test_case_id)
    if test_case is None or test_case.project_id != project_id:
        raise HTTPException(status_code=404, detail="Test case not found")
    return test_case


@router.get("", response_model=list[TestCaseRead])
def list_test_cases(project: ProjectDep, session: SessionDep) -> list[TestCase]:
    return list(TestCaseRepository(session).list(project.id))  # type: ignore[arg-type]


@router.post("", response_model=TestCaseRead, status_code=201)
def create_test_case(payload: TestCaseCreate, project: ProjectDep, session: SessionDep) -> TestCase:
    return TestCaseRepository(session).save(TestCase(**payload.model_dump(), project_id=project.id))  # type: ignore[arg-type]


@router.post("/import", response_model=list[TestCaseRead], status_code=201)
def import_test_cases(payload: list[TestCaseCreate], project: ProjectDep, session: SessionDep) -> list[TestCase]:
    """Accepts the same JSON shape the course notebook writes to dataset.json."""
    cases = [TestCase(**item.model_dump(), project_id=project.id) for item in payload]  # type: ignore[arg-type]
    return TestCaseRepository(session).save_many(cases)


@router.post("/generate", response_model=GenerateDatasetResponse)
def generate(
    payload: GenerateDatasetRequest,
    project: ProjectDep,
    session: SessionDep,
    client: LLMDep,
    settings: SettingsDep,
) -> GenerateDatasetResponse:
    if not project.inputs_spec:
        raise HTTPException(status_code=400, detail="Define at least one prompt input before generating a dataset")
    try:
        generated, errors = generate_dataset(
            client,
            settings.resolved_generator_model,
            project.task_description,
            project.inputs_spec,
            payload.num_cases,
            settings.max_concurrent_tasks,
        )
    except Exception as error:
        raise llm_error(error) from error

    cases = [TestCase(**case, project_id=project.id) for case in generated]  # type: ignore[arg-type]
    saved = TestCaseRepository(session).save_many(cases)
    return GenerateDatasetResponse(
        created=[TestCaseRead.model_validate(case) for case in saved],
        errors=errors,
    )


@router.put("/{test_case_id}", response_model=TestCaseRead)
def update_test_case(test_case_id: int, payload: TestCaseCreate, project: ProjectDep, session: SessionDep) -> TestCase:
    test_case = _get_case(session, project.id, test_case_id)  # type: ignore[arg-type]
    for key, value in payload.model_dump().items():
        setattr(test_case, key, value)
    return TestCaseRepository(session).save(test_case)


@router.delete("/{test_case_id}", status_code=204)
def delete_test_case(test_case_id: int, project: ProjectDep, session: SessionDep) -> None:
    TestCaseRepository(session).delete(_get_case(session, project.id, test_case_id))  # type: ignore[arg-type]
