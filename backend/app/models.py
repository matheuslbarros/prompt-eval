from datetime import datetime, timezone
from enum import Enum
from typing import Any

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class OutputFormat(str, Enum):
    none = "none"
    json = "json"
    python = "python"
    regex = "regex"


class RunStatus(str, Enum):
    pending = "pending"
    running = "running"
    completed = "completed"
    failed = "failed"


class Project(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    task_description: str
    # {"input_name": "description of the input"}
    inputs_spec: dict[str, str] = Field(default_factory=dict, sa_column=Column(JSON))
    # Mandatory requirements: violating any caps the model grade at 3
    extra_criteria: str = ""
    # Expected output format; enables code-based (syntax) grading when != none
    output_format: OutputFormat = OutputFormat.none
    created_at: datetime = Field(default_factory=utc_now)


class PromptVersion(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="project.id", index=True)
    version: int
    label: str = ""
    notes: str = ""
    system_prompt: str = ""
    # User message template with {input_name} placeholders
    template: str
    # Optional assistant prefill, e.g. "```json"
    prefill: str = ""
    stop_sequences: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    model: str = ""
    temperature: float = 1.0
    max_tokens: int = 1000
    created_at: datetime = Field(default_factory=utc_now)


class TestCase(SQLModel, table=True):
    __test__ = False  # keep pytest from collecting this class

    id: int | None = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="project.id", index=True)
    scenario: str = ""
    prompt_inputs: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    solution_criteria: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=utc_now)


class EvalRun(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="project.id", index=True)
    prompt_version_id: int = Field(foreign_key="promptversion.id", index=True)
    status: RunStatus = RunStatus.pending
    model: str
    grader_model: str
    total: int = 0
    completed: int = 0
    average_score: float | None = None
    pass_rate: float | None = None
    error: str | None = None
    created_at: datetime = Field(default_factory=utc_now)
    finished_at: datetime | None = None


class EvalResult(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    run_id: int = Field(foreign_key="evalrun.id", index=True)
    test_case_id: int | None = Field(default=None, foreign_key="testcase.id")
    # Snapshot so results stay readable after the dataset is edited
    test_case_snapshot: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    rendered_prompt: str = ""
    output: str = ""
    model_score: float | None = None
    syntax_score: float | None = None
    score: float = 0
    strengths: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    weaknesses: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    reasoning: str = ""
    error: str | None = None
    duration_ms: int = 0
