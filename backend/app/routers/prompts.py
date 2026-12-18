from fastapi import APIRouter, HTTPException

from app.models import PromptVersion
from app.repositories.repos import PromptRepository
from app.routers.deps import LLMDep, ProjectDep, SessionDep, SettingsDep, llm_error
from app.schemas import PlaygroundRequest, PlaygroundResponse, PromptCreate, PromptRead, PromptUpdate
from app.services.eval_service import run_prompt
from app.services.project_service import to_prompt_read

router = APIRouter(prefix="/api/projects/{project_id}/prompts", tags=["prompts"])


def _get_prompt(session: SessionDep, project_id: int, prompt_id: int) -> PromptVersion:
    prompt = PromptRepository(session).get(prompt_id)
    if prompt is None or prompt.project_id != project_id:
        raise HTTPException(status_code=404, detail="Prompt version not found")
    return prompt


@router.get("", response_model=list[PromptRead])
def list_prompts(project: ProjectDep, session: SessionDep) -> list[PromptRead]:
    return [to_prompt_read(session, p) for p in PromptRepository(session).list(project.id)]  # type: ignore[arg-type]


@router.post("", response_model=PromptRead, status_code=201)
def create_prompt(payload: PromptCreate, project: ProjectDep, session: SessionDep) -> PromptRead:
    """Prompt versions are immutable: editing a prompt means saving a new version."""
    repo = PromptRepository(session)
    prompt = PromptVersion(
        **payload.model_dump(),
        project_id=project.id,  # type: ignore[arg-type]
        version=repo.next_version(project.id),  # type: ignore[arg-type]
    )
    return to_prompt_read(session, repo.save(prompt))


@router.get("/{prompt_id}", response_model=PromptRead)
def get_prompt(prompt_id: int, project: ProjectDep, session: SessionDep) -> PromptRead:
    return to_prompt_read(session, _get_prompt(session, project.id, prompt_id))  # type: ignore[arg-type]


@router.patch("/{prompt_id}", response_model=PromptRead)
def update_prompt(prompt_id: int, payload: PromptUpdate, project: ProjectDep, session: SessionDep) -> PromptRead:
    """Only metadata (label, notes) is editable, so past runs stay reproducible."""
    prompt = _get_prompt(session, project.id, prompt_id)  # type: ignore[arg-type]
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(prompt, key, value)
    return to_prompt_read(session, PromptRepository(session).save(prompt))


@router.delete("/{prompt_id}", status_code=204)
def delete_prompt(prompt_id: int, project: ProjectDep, session: SessionDep) -> None:
    PromptRepository(session).delete(_get_prompt(session, project.id, prompt_id))  # type: ignore[arg-type]


@router.post("/playground", response_model=PlaygroundResponse)
def playground(
    payload: PlaygroundRequest, project: ProjectDep, client: LLMDep, settings: SettingsDep
) -> PlaygroundResponse:
    """Run an unsaved prompt once against ad-hoc inputs."""
    draft = PromptVersion(**payload.prompt.model_dump(), project_id=project.id, version=0)  # type: ignore[arg-type]
    try:
        rendered, output = run_prompt(client, draft, payload.prompt_inputs, settings.resolved_default_model)
    except Exception as error:
        raise llm_error(error) from error
    return PlaygroundResponse(rendered_prompt=rendered, output=output)
