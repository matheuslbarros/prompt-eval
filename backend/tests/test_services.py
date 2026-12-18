import pytest

from app.llm.client import parse_json_response
from app.models import OutputFormat
from app.services.code_validators import grade_syntax, strip_code_fence
from app.services.linter_service import lint_prompt
from app.services.templating import extract_placeholders, render

GOOD_PROMPT = """Generate a one-day meal plan for an athlete that meets their dietary restrictions.

<athlete_information>
- Height: {height}
- Restrictions: {restrictions}
</athlete_information>

Guidelines:
1. Include accurate daily calorie amount
2. Show protein, fat, and carb amounts
3. Format the plan as a bulleted list

<sample_input>height: 170</sample_input>
<ideal_output>Calories: 2500</ideal_output>
This example is ideal because it lists calories and macros.
"""


class TestTemplating:
    def test_render_replaces_known_and_keeps_unknown(self) -> None:
        assert render("Hi {name}, {missing}", {"name": "Ana"}) == "Hi Ana, {missing}"

    def test_escaped_braces_become_literal(self) -> None:
        assert render('{{"a": {x}}}', {"x": 1}) == '{"a": 1}'

    def test_substituted_values_are_not_reprocessed(self) -> None:
        assert render("{a}", {"a": "{{b}}"}) == "{{b}}"

    def test_extract_placeholders_ignores_escaped(self) -> None:
        assert extract_placeholders("{a} {{b}} {a} {c}") == ["a", "c"]


class TestJsonParsing:
    @pytest.mark.parametrize(
        "text",
        ['{"a": 1}', '```json\n{"a": 1}\n```', 'Sure! Here you go:\n{"a": 1}\nThanks'],
    )
    def test_parses_common_shapes(self, text: str) -> None:
        assert parse_json_response(text) == {"a": 1}

    def test_raises_on_garbage(self) -> None:
        with pytest.raises(ValueError):
            parse_json_response("no json here")


class TestCodeValidators:
    def test_strip_fence(self) -> None:
        assert strip_code_fence("```python\nx = 1\n```") == "x = 1"

    @pytest.mark.parametrize(
        ("output", "fmt", "expected"),
        [
            ('{"a": 1}', OutputFormat.json, 10),
            ("{a: 1}", OutputFormat.json, 0),
            ("def f():\n    return 1", OutputFormat.python, 10),
            ("def f(:", OutputFormat.python, 0),
            (r"^\d{3}$", OutputFormat.regex, 10),
            ("(unclosed", OutputFormat.regex, 0),
            ("anything", OutputFormat.none, None),
        ],
    )
    def test_grade_syntax(self, output: str, fmt: OutputFormat, expected: float | None) -> None:
        assert grade_syntax(output, fmt) == expected


class TestLinter:
    def test_good_prompt_passes_all(self) -> None:
        report = lint_prompt(GOOD_PROMPT, {"height": "cm", "restrictions": "diet"})
        statuses = {c.id: c.status for c in report.checks}
        assert statuses == {
            "clear_direct": "pass",
            "specific": "pass",
            "xml_tags": "pass",
            "examples": "pass",
            "placeholders": "pass",
            "output_format": "pass",
        }
        assert report.score == 100

    def test_weak_prompt_is_flagged(self) -> None:
        report = lint_prompt("What should {athlete} eat? {extra}", {"athlete": "info", "goal": "goal"})
        statuses = {c.id: c.status for c in report.checks}
        assert statuses["clear_direct"] == "warn"
        assert statuses["specific"] == "fail"
        assert statuses["xml_tags"] == "fail"
        assert statuses["placeholders"] == "fail"
        assert report.score < 50

    def test_generic_tag_name_warns(self) -> None:
        report = lint_prompt("Summarize the text.\n<data>{text}</data>", {"text": "t"})
        xml = next(c for c in report.checks if c.id == "xml_tags")
        assert xml.status == "warn"

    def test_expected_format_not_mentioned_warns(self) -> None:
        report = lint_prompt("Write a regex.\n<task>{task}</task>", {"task": "t"}, OutputFormat.json)
        fmt = next(c for c in report.checks if c.id == "output_format")
        assert fmt.status == "warn"
