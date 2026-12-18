from dataclasses import dataclass, field
from textwrap import dedent
from typing import Any

from app.llm.client import ChatRequest, LLMClient, build_messages, parse_json_response
from app.models import OutputFormat
from app.services.code_validators import grade_syntax
from app.services.templating import render

EXTRA_CRITERIA_TEMPLATE = dedent(
    """
    Mandatory Requirements - ANY VIOLATION MEANS AUTOMATIC FAILURE (score of 3 or lower):
    <extra_important_criteria>
    {extra_criteria}
    </extra_important_criteria>
    """
)

GRADER_TEMPLATE = dedent(
    """
    Your task is to evaluate the following AI-generated solution with EXTREME RIGOR.

    Original task description:
    <task_description>
    {task_description}
    </task_description>

    Original task inputs:
    <task_inputs>
    {prompt_inputs}
    </task_inputs>

    Solution to Evaluate:
    <solution>
    {output}
    </solution>

    Criteria you should use to evaluate the solution:
    <criteria>
    {solution_criteria}
    </criteria>

    {extra_criteria_section}

    Scoring Guidelines:
    * Score 1-3: Solution fails to meet one or more MANDATORY requirements
    * Score 4-6: Solution meets all mandatory requirements but has significant deficiencies in secondary criteria
    * Score 7-8: Solution meets all mandatory requirements and most secondary criteria, with minor issues
    * Score 9-10: Solution meets all mandatory and secondary criteria

    IMPORTANT SCORING INSTRUCTIONS:
    * Grade the output based ONLY on the listed criteria. Do not add your own extra requirements.
    * If a solution meets all of the mandatory and secondary criteria give it a 10
    * Don't complain that the solution "only" meets the criteria. Solutions shouldn't go above and beyond.
    * ANY violation of a mandatory requirement MUST result in a score of 3 or lower
    * The full 1-10 scale should be utilized - don't hesitate to give low scores when warranted

    Output Format
    Respond ONLY with a JSON object inside a ```json code block, with these fields in this order:
    - "strengths": an array of 1-3 key strengths
    - "weaknesses": an array of 1-3 key areas for improvement
    - "reasoning": a concise explanation of your overall assessment
    - "score": a number between 1 and 10
    """
)


@dataclass
class Grade:
    model_score: float
    syntax_score: float | None
    score: float
    reasoning: str
    strengths: list[str] = field(default_factory=list)
    weaknesses: list[str] = field(default_factory=list)


def _format_inputs(prompt_inputs: dict[str, Any]) -> str:
    return "\n".join(f"<{key}>\n{value}\n</{key}>" for key, value in prompt_inputs.items())


def _clamp_score(value: Any) -> float:
    try:
        return max(1.0, min(10.0, float(value)))
    except (TypeError, ValueError):
        raise ValueError(f"Grader returned a non-numeric score: {value!r}") from None


def grade_with_model(
    client: LLMClient,
    model: str,
    task_description: str,
    test_case: dict[str, Any],
    output: str,
    extra_criteria: str,
) -> dict[str, Any]:
    extra_section = (
        render(EXTRA_CRITERIA_TEMPLATE, {"extra_criteria": extra_criteria.strip()}) if extra_criteria.strip() else ""
    )
    prompt = render(
        GRADER_TEMPLATE,
        {
            "task_description": task_description,
            "prompt_inputs": _format_inputs(test_case.get("prompt_inputs", {})),
            "output": output,
            "solution_criteria": "\n".join(f"- {c}" for c in test_case.get("solution_criteria", [])),
            "extra_criteria_section": extra_section,
        },
    )
    text = client.chat(
        ChatRequest(
            model=model,
            messages=build_messages(prompt),
            temperature=0.0,
            max_tokens=4000,
        )
    )
    data = parse_json_response(text)
    if not isinstance(data, dict) or "score" not in data:
        raise ValueError("Grader response is missing a score")
    return data


def grade_output(
    client: LLMClient,
    model: str,
    task_description: str,
    test_case: dict[str, Any],
    output: str,
    extra_criteria: str,
    output_format: OutputFormat,
) -> Grade:
    """Model grade, combined with a syntax grade when an output format is expected.

    Final score = (model_score + syntax_score) / 2, as in the course.
    """
    data = grade_with_model(client, model, task_description, test_case, output, extra_criteria)
    model_score = _clamp_score(data.get("score"))
    syntax_score = grade_syntax(output, output_format)
    score = model_score if syntax_score is None else (model_score + syntax_score) / 2

    return Grade(
        model_score=model_score,
        syntax_score=syntax_score,
        score=round(score, 2),
        reasoning=str(data.get("reasoning", "")),
        strengths=[str(s) for s in data.get("strengths", [])],
        weaknesses=[str(w) for w in data.get("weaknesses", [])],
    )
