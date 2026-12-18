import re
from typing import Any

# Single pass: escaped braces or a placeholder, so substituted values are never re-processed
_TOKEN = re.compile(r"\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}")


def extract_placeholders(template: str) -> list[str]:
    seen: list[str] = []
    for match in _TOKEN.finditer(template):
        name = match.group(1)
        if name and name not in seen:
            seen.append(name)
    return seen


def render(template: str, variables: dict[str, Any]) -> str:
    """Replace {name} with variables[name]; unknown placeholders are left as-is.

    Literal braces can be written as {{ and }}.
    """

    def replace(match: re.Match[str]) -> str:
        token = match.group(0)
        if token == "{{":
            return "{"
        if token == "}}":
            return "}"
        name = match.group(1)
        return str(variables[name]) if name in variables else token

    return _TOKEN.sub(replace, template)


def placeholder_spans(template: str) -> list[tuple[str, int, int]]:
    """(name, start, end) for every placeholder occurrence."""
    return [(match.group(1), match.start(), match.end()) for match in _TOKEN.finditer(template) if match.group(1)]
