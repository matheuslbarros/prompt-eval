from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Session

from app.config import get_settings
from app.db import get_engine, init_db
from app.routers import projects, prompts, runs, test_cases
from app.services.eval_service import fail_interrupted_runs

load_dotenv()


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    init_db()
    with Session(get_engine()) as session:
        fail_interrupted_runs(session)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Prompt Evaluation", version="0.1.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    for module in (projects, prompts, test_cases, runs):
        app.include_router(module.router)

    @app.get("/api/health")
    def health() -> dict:
        return {
            "status": "ok",
            "provider": settings.llm_provider,
            "api_key_configured": settings.api_key_configured,
            "default_model": settings.resolved_default_model,
            "grader_model": settings.resolved_grader_model,
            "generator_model": settings.resolved_generator_model,
            "pass_threshold": settings.pass_threshold,
        }

    return app


app = create_app()
