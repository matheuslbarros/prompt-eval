from __future__ import annotations

from collections.abc import Sequence

from sqlmodel import Session, col, delete, func, select

from app.models import EvalResult, EvalRun, Project, PromptVersion, TestCase


class ProjectRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def list(self) -> Sequence[Project]:
        return self.session.exec(select(Project).order_by(col(Project.created_at).desc())).all()

    def get(self, project_id: int) -> Project | None:
        return self.session.get(Project, project_id)

    def save(self, project: Project) -> Project:
        self.session.add(project)
        self.session.commit()
        self.session.refresh(project)
        return project

    def delete(self, project: Project) -> None:
        run_ids = select(EvalRun.id).where(EvalRun.project_id == project.id)
        self.session.exec(delete(EvalResult).where(col(EvalResult.run_id).in_(run_ids)))
        self.session.exec(delete(EvalRun).where(EvalRun.project_id == project.id))
        self.session.exec(delete(TestCase).where(TestCase.project_id == project.id))
        self.session.exec(delete(PromptVersion).where(PromptVersion.project_id == project.id))
        self.session.delete(project)
        self.session.commit()

    def counts(self, project_id: int) -> dict[str, int]:
        def count(model, field) -> int:
            return self.session.exec(select(func.count()).select_from(model).where(field == project_id)).one()

        return {
            "prompt_count": count(PromptVersion, PromptVersion.project_id),
            "test_case_count": count(TestCase, TestCase.project_id),
            "run_count": count(EvalRun, EvalRun.project_id),
        }


class PromptRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def list(self, project_id: int) -> Sequence[PromptVersion]:
        query = select(PromptVersion).where(PromptVersion.project_id == project_id)
        return self.session.exec(query.order_by(col(PromptVersion.version).desc())).all()

    def get(self, prompt_id: int) -> PromptVersion | None:
        return self.session.get(PromptVersion, prompt_id)

    def next_version(self, project_id: int) -> int:
        query = select(func.max(PromptVersion.version)).where(PromptVersion.project_id == project_id)
        current = self.session.exec(query).one()
        return (current or 0) + 1

    def save(self, prompt: PromptVersion) -> PromptVersion:
        self.session.add(prompt)
        self.session.commit()
        self.session.refresh(prompt)
        return prompt

    def delete(self, prompt: PromptVersion) -> None:
        run_ids = select(EvalRun.id).where(EvalRun.prompt_version_id == prompt.id)
        self.session.exec(delete(EvalResult).where(col(EvalResult.run_id).in_(run_ids)))
        self.session.exec(delete(EvalRun).where(EvalRun.prompt_version_id == prompt.id))
        self.session.delete(prompt)
        self.session.commit()


class TestCaseRepository:
    __test__ = False

    def __init__(self, session: Session) -> None:
        self.session = session

    def list(self, project_id: int) -> Sequence[TestCase]:
        query = select(TestCase).where(TestCase.project_id == project_id)
        return self.session.exec(query.order_by(col(TestCase.id))).all()

    def get(self, test_case_id: int) -> TestCase | None:
        return self.session.get(TestCase, test_case_id)

    def save(self, test_case: TestCase) -> TestCase:
        self.session.add(test_case)
        self.session.commit()
        self.session.refresh(test_case)
        return test_case

    def save_many(self, test_cases: list[TestCase]) -> list[TestCase]:
        self.session.add_all(test_cases)
        self.session.commit()
        for test_case in test_cases:
            self.session.refresh(test_case)
        return test_cases

    def delete(self, test_case: TestCase) -> None:
        # Results keep their snapshot; just detach the reference
        results = self.session.exec(select(EvalResult).where(EvalResult.test_case_id == test_case.id)).all()
        for result in results:
            result.test_case_id = None
            self.session.add(result)
        self.session.delete(test_case)
        self.session.commit()


class RunRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def list(self, project_id: int) -> Sequence[EvalRun]:
        query = select(EvalRun).where(EvalRun.project_id == project_id)
        return self.session.exec(query.order_by(col(EvalRun.created_at).desc())).all()

    def get(self, run_id: int) -> EvalRun | None:
        return self.session.get(EvalRun, run_id)

    def save(self, run: EvalRun) -> EvalRun:
        self.session.add(run)
        self.session.commit()
        self.session.refresh(run)
        return run

    def results(self, run_id: int) -> Sequence[EvalResult]:
        query = select(EvalResult).where(EvalResult.run_id == run_id).order_by(col(EvalResult.id))
        return self.session.exec(query).all()

    def add_result(self, result: EvalResult) -> EvalResult:
        self.session.add(result)
        self.session.commit()
        self.session.refresh(result)
        return result

    def delete(self, run: EvalRun) -> None:
        self.session.exec(delete(EvalResult).where(EvalResult.run_id == run.id))
        self.session.delete(run)
        self.session.commit()
