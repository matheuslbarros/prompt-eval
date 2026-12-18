from typing import Annotated

from fastapi import Depends, HTTPException
from sqlmodel import Session

from app.config import Settings, get_settings
from app.db import get_session
from app.llm.client import LLMClient
from app.llm.provider import get_llm_client
from app.models import Project

SessionDep = Annotated[Session, Depends(get_session)]
SettingsDep = Annotated[Settings, Depends(get_settings)]
LLMDep = Annotated[LLMClient, Depends(get_llm_client)]


def get_project_or_404(project_id: int, session: SessionDep) -> Project:
    project = session.get(Project, project_id)
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


ProjectDep = Annotated[Project, Depends(get_project_or_404)]


def llm_error(error: Exception) -> HTTPException:
    return HTTPException(status_code=502, detail=f"LLM call failed: {type(error).__name__}: {error}")
