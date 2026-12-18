from sqlmodel import Session, col, func, select

from app.models import EvalRun, Project, PromptVersion, RunStatus
from app.repositories.repos import ProjectRepository
from app.schemas import ProjectRead, PromptRead, RunRead


def to_project_read(session: Session, project: Project) -> ProjectRead:
    counts = ProjectRepository(session).counts(project.id)  # type: ignore[arg-type]
    best = session.exec(
        select(func.max(EvalRun.average_score)).where(
            EvalRun.project_id == project.id, EvalRun.status == RunStatus.completed
        )
    ).one()
    return ProjectRead.model_validate(project).model_copy(update={**counts, "best_score": best})


def to_prompt_read(session: Session, prompt: PromptVersion) -> PromptRead:
    latest = session.exec(
        select(EvalRun.average_score)
        .where(EvalRun.prompt_version_id == prompt.id, EvalRun.status == RunStatus.completed)
        .order_by(col(EvalRun.created_at).desc())
        .limit(1)
    ).first()
    return PromptRead.model_validate(prompt).model_copy(update={"latest_score": latest})


def to_run_read(session: Session, run: EvalRun) -> RunRead:
    prompt = session.get(PromptVersion, run.prompt_version_id)
    return RunRead.model_validate(run).model_copy(
        update={
            "prompt_version": prompt.version if prompt else None,
            "prompt_label": prompt.label if prompt else "",
        }
    )
