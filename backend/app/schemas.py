import re
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models import OutputFormat, RunStatus

_IDENTIFIER = r"^[A-Za-z_][A-Za-z0-9_]*$"


def _validate_inputs_spec(value: dict[str, str]) -> dict[str, str]:
    for key in value:
        if not re.match(_IDENTIFIER, key):
            raise ValueError(f'Input name "{key}" must be a valid identifier (letters, digits, underscore)')
    return value


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- Projects ----------
class ProjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    task_description: str = Field(min_length=1)
    inputs_spec: dict[str, str] = Field(default_factory=dict)
    extra_criteria: str = ""
    output_format: OutputFormat = OutputFormat.none

    @field_validator("inputs_spec")
    @classmethod
    def check_inputs(cls, value: dict[str, str]) -> dict[str, str]:
        return _validate_inputs_spec(value)


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    task_description: str | None = Field(default=None, min_length=1)
    inputs_spec: dict[str, str] | None = None
    extra_criteria: str | None = None
    output_format: OutputFormat | None = None

    @field_validator("inputs_spec")
    @classmethod
    def check_inputs(cls, value: dict[str, str] | None) -> dict[str, str] | None:
        return _validate_inputs_spec(value) if value is not None else value


class ProjectRead(ORM):
    id: int
    name: str
    task_description: str
    inputs_spec: dict[str, str]
    extra_criteria: str
    output_format: OutputFormat
    created_at: datetime
    prompt_count: int = 0
    test_case_count: int = 0
    run_count: int = 0
    best_score: float | None = None


# ---------- Prompt versions ----------
class PromptBase(BaseModel):
    label: str = ""
    notes: str = ""
    system_prompt: str = ""
    template: str = Field(min_length=1)
    prefill: str = ""
    stop_sequences: list[str] = Field(default_factory=list, max_length=4)
    model: str = ""
    temperature: float = Field(default=1.0, ge=0, le=1)
    max_tokens: int = Field(default=1000, ge=1, le=64000)


class PromptCreate(PromptBase):
    pass


class PromptUpdate(BaseModel):
    label: str | None = None
    notes: str | None = None


class PromptRead(PromptBase, ORM):
    id: int
    project_id: int
    version: int
    created_at: datetime
    latest_score: float | None = None


class LintRequest(BaseModel):
    template: str
    prefill: str = ""


class ReviewRequest(BaseModel):
    template: str = Field(min_length=1)
    system_prompt: str = ""


class PlaygroundRequest(BaseModel):
    prompt: PromptBase
    prompt_inputs: dict[str, Any]


class PlaygroundResponse(BaseModel):
    rendered_prompt: str
    output: str


# ---------- Test cases ----------
class TestCaseBase(BaseModel):
    __test__ = False

    scenario: str = ""
    prompt_inputs: dict[str, Any] = Field(default_factory=dict)
    solution_criteria: list[str] = Field(default_factory=list)


class TestCaseCreate(TestCaseBase):
    __test__ = False


class TestCaseRead(TestCaseBase, ORM):
    __test__ = False

    id: int
    project_id: int
    created_at: datetime


class GenerateDatasetRequest(BaseModel):
    num_cases: int = Field(default=5, ge=1, le=50)


class GenerateDatasetResponse(BaseModel):
    created: list[TestCaseRead]
    errors: list[str]


# ---------- Runs ----------
class RunCreate(BaseModel):
    prompt_version_id: int


class RunRead(ORM):
    id: int
    project_id: int
    prompt_version_id: int
    prompt_version: int | None = None
    prompt_label: str = ""
    status: RunStatus
    model: str
    grader_model: str
    total: int
    completed: int
    average_score: float | None
    pass_rate: float | None
    error: str | None
    created_at: datetime
    finished_at: datetime | None


class ResultRead(ORM):
    id: int
    run_id: int
    test_case_id: int | None
    test_case_snapshot: dict[str, Any]
    rendered_prompt: str
    output: str
    model_score: float | None
    syntax_score: float | None
    score: float
    strengths: list[str]
    weaknesses: list[str]
    reasoning: str
    error: str | None
    duration_ms: int


class RunDetail(RunRead):
    results: list[ResultRead]


class CompareRow(BaseModel):
    test_case_id: int | None
    scenario: str
    scores: dict[int, float | None]  # run_id -> score


class CompareResponse(BaseModel):
    runs: list[RunRead]
    rows: list[CompareRow]
