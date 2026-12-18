from fastapi import APIRouter, HTTPException

from app.models import Project
from app.repositories.repos import ProjectRepository
from app.routers.deps import LLMDep, ProjectDep, SessionDep, SettingsDep, llm_error
from app.schemas import LintRequest, ProjectCreate, ProjectRead, ProjectUpdate, ReviewRequest
from app.services.linter_service import lint_prompt, review_with_model
from app.services.project_service import to_project_read

router = APIRouter(prefix="/api/projects", tags=["projects"])


@router.get("", response_model=list[ProjectRead])
def list_projects(session: SessionDep) -> list[ProjectRead]:
    return [to_project_read(session, project) for project in ProjectRepository(session).list()]


@router.post("", response_model=ProjectRead, status_code=201)
def create_project(payload: ProjectCreate, session: SessionDep) -> ProjectRead:
    project = ProjectRepository(session).save(Project(**payload.model_dump()))
    return to_project_read(session, project)


@router.get("/{project_id}", response_model=ProjectRead)
def get_project(project: ProjectDep, session: SessionDep) -> ProjectRead:
    return to_project_read(session, project)


@router.patch("/{project_id}", response_model=ProjectRead)
def update_project(payload: ProjectUpdate, project: ProjectDep, session: SessionDep) -> ProjectRead:
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(project, key, value)
    return to_project_read(session, ProjectRepository(session).save(project))


@router.delete("/{project_id}", status_code=204)
def delete_project(project: ProjectDep, session: SessionDep) -> None:
    ProjectRepository(session).delete(project)


@router.post("/{project_id}/lint")
def lint(payload: LintRequest, project: ProjectDep) -> dict:
    return lint_prompt(payload.template, project.inputs_spec, project.output_format, payload.prefill).to_dict()


@router.post("/{project_id}/review")
def review(payload: ReviewRequest, project: ProjectDep, client: LLMDep, settings: SettingsDep) -> dict:
    try:
        return review_with_model(
            client, settings.resolved_generator_model, project.task_description, payload.system_prompt, payload.template
        )
    except ValueError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error
    except Exception as error:
        raise llm_error(error) from error
