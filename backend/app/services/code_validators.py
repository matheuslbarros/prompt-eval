import ast
import json
import re

from app.models import OutputFormat

_FENCE = re.compile(r"^```[A-Za-z0-9_-]*\s*\n?(.*?)\n?```\s*$", re.DOTALL)


def strip_code_fence(text: str) -> str:
    stripped = text.strip()
    match = _FENCE.match(stripped)
    return match.group(1).strip() if match else stripped


def validate_json(text: str) -> float:
    try:
        json.loads(strip_code_fence(text))
        return 10
    except (json.JSONDecodeError, ValueError):
        return 0


def validate_python(text: str) -> float:
    try:
        ast.parse(strip_code_fence(text))
        return 10
    except SyntaxError:
        return 0


def validate_regex(text: str) -> float:
    try:
        re.compile(strip_code_fence(text))
        return 10
    except re.error:
        return 0


_VALIDATORS = {
    OutputFormat.json: validate_json,
    OutputFormat.python: validate_python,
    OutputFormat.regex: validate_regex,
}


def grade_syntax(output: str, output_format: OutputFormat) -> float | None:
    """Return 10/0 for valid/invalid syntax, or None when no format is expected."""
    validator = _VALIDATORS.get(output_format)
    return validator(output) if validator else None
