"""Static checks of a prompt against the techniques from the Anthropic prompt engineering course."""

import re
from dataclasses import asdict, dataclass
from textwrap import dedent
from typing import Any, Literal

from app.llm.client import ChatRequest, LLMClient, build_messages, parse_json_response
from app.models import OutputFormat
from app.services.templating import placeholder_spans, render

Status = Literal["pass", "warn", "fail"]

ACTION_VERBS = {
    "analyze", "answer", "assess", "build", "calculate", "categorize", "check", "choose",
    "classify", "compare", "compose", "convert", "create", "critique", "debug", "decide",
    "define", "describe", "design", "detect", "determine", "draft", "edit", "evaluate",
    "explain", "extract", "find", "fix", "format", "generate", "give", "grade", "identify",
    "improve", "label", "list", "make", "map", "match", "outline", "parse", "plan",
    "predict", "produce", "proofread", "provide", "rank", "rate", "read", "recommend",
    "refactor", "review", "rewrite", "score", "select", "simplify", "solve", "sort",
    "suggest", "summarize", "tag", "transform", "translate", "validate", "verify", "write",
}  # fmt: skip

GENERIC_TAG_NAMES = {"data", "input", "inputs", "text", "content", "info", "context", "stuff", "var"}

_LIST_ITEM = re.compile(r"^\s*(?:\d+[.)]|[-*•])\s+\S", re.MULTILINE)
_STEP_HINT = re.compile(r"\b(step\s*\d|steps?:|first,|then,|finally,|before you answer|think through)", re.I)
_TAG = re.compile(r"<(/?)([A-Za-z_][\w-]*)>")
_EXAMPLE_TAG = re.compile(r"<\s*(example\w*|sample\w*|ideal_output\w*)\s*>", re.I)
_EXAMPLE_TEXT = re.compile(r"\b(for example|example:|here is an example|e\.g\.)", re.I)
_IDEAL_EXPLANATION = re.compile(
    r"\b(ideal (?:output|response|answer)? ?because|this is (?:an )?ideal|is ideal because|because it)\b", re.I
)
_OUTPUT_FORMAT_HINT = re.compile(
    r"\b(format|respond (?:with|only)|output|return only|in json|as json|structure|markdown|bullet)\b", re.I
)


@dataclass
class LintCheck:
    id: str
    technique: str
    status: Status
    message: str
    tip: str = ""


@dataclass
class LintReport:
    score: int
    checks: list[LintCheck]

    def to_dict(self) -> dict[str, Any]:
        return {"score": self.score, "checks": [asdict(check) for check in self.checks]}


def _first_line(text: str) -> str:
    for line in text.splitlines():
        if line.strip():
            return line.strip()
    return ""


def check_clear_and_direct(template: str) -> LintCheck:
    line = _first_line(template)
    words = re.findall(r"[A-Za-z']+", line)
    first_word = words[0].lower() if words else ""
    technique = "Be clear and direct"
    tip = 'Start with an action verb and the exact task, e.g. "Generate a one-day meal plan for an athlete..."'

    if not line:
        return LintCheck("clear_direct", technique, "fail", "The prompt is empty.", tip)
    if line.startswith("{") or line.startswith("<"):
        return LintCheck(
            "clear_direct", technique, "warn",
            "The prompt opens with interpolated content or a tag instead of the task.", tip,
        )  # fmt: skip
    starts_with_verb = first_word in ACTION_VERBS or (
        first_word == "please" and len(words) > 1 and words[1].lower() in ACTION_VERBS
    )
    if starts_with_verb:
        if len(line) > 250:
            return LintCheck(
                "clear_direct", technique, "warn",
                "First line starts with an action verb but is long; keep the task statement tight.", tip,
            )  # fmt: skip
        return LintCheck("clear_direct", technique, "pass", f'First line starts with the action verb "{words[0]}".')
    return LintCheck(
        "clear_direct", technique, "warn",
        f'First line starts with "{words[0] if words else line[:20]}" rather than an action verb.', tip,
    )  # fmt: skip


def check_specific(template: str) -> LintCheck:
    items = len(_LIST_ITEM.findall(template))
    has_steps = bool(_STEP_HINT.search(template))
    technique = "Be specific (guidelines / steps)"
    if items >= 2:
        detail = " Includes step-style guidance too." if has_steps else ""
        return LintCheck("specific", technique, "pass", f"Found {items} guideline items.{detail}")
    if has_steps:
        return LintCheck(
            "specific", technique, "warn",
            "Mentions steps but has no explicit list of guidelines.",
            "List the output attributes you want (length, structure, must-include items) as bullets or numbers.",
        )  # fmt: skip
    return LintCheck(
        "specific", technique, "fail",
        "No guidelines found.",
        "Add Type A guidelines (qualities of the output) and, for complex tasks, Type B steps for the reasoning.",
    )  # fmt: skip


def _enclosing_tags(template: str, position: int) -> list[str]:
    stack: list[str] = []
    for match in _TAG.finditer(template[:position]):
        closing, name = match.group(1), match.group(2)
        if closing:
            if name in stack:
                while stack and stack.pop() != name:
                    pass
        else:
            stack.append(name)
    closers = {m.group(2) for m in _TAG.finditer(template[position:]) if m.group(1)}
    return [name for name in stack if name in closers]


def check_xml_tags(template: str) -> LintCheck:
    technique = "Structure with XML tags"
    spans = placeholder_spans(template)
    if not spans:
        return LintCheck("xml_tags", technique, "warn", "No interpolated inputs to wrap.", "")

    unwrapped = sorted({name for name, start, _ in spans if not _enclosing_tags(template, start)})
    tag_names = {m.group(2).lower() for m in _TAG.finditer(template)}
    generic = sorted(tag_names & GENERIC_TAG_NAMES)

    if unwrapped:
        return LintCheck(
            "xml_tags", technique, "fail",
            f"Inputs not wrapped in XML tags: {', '.join(unwrapped)}.",
            "Wrap interpolated content in descriptive tags, e.g. <athlete_information>{height}</athlete_information>.",
        )  # fmt: skip
    if generic:
        return LintCheck(
            "xml_tags", technique, "warn",
            f"All inputs are wrapped, but some tag names are generic: {', '.join(generic)}.",
            'Prefer descriptive names ("sales_records" over "data").',
        )  # fmt: skip
    return LintCheck("xml_tags", technique, "pass", "All inputs are wrapped in descriptive XML tags.")


def check_examples(template: str) -> LintCheck:
    technique = "Provide examples (one/multi-shot)"
    tagged = len(_EXAMPLE_TAG.findall(template))
    tip = "Add a <sample_input>/<ideal_output> pair after the guidelines and explain why the output is ideal."
    if tagged:
        if _IDEAL_EXPLANATION.search(template):
            return LintCheck(
                "examples", technique, "pass", "Includes tagged examples with an explanation of why they're ideal."
            )
        return LintCheck(
            "examples", technique, "warn",
            "Includes tagged examples but doesn't explain what makes them ideal.", tip,
        )  # fmt: skip
    if _EXAMPLE_TEXT.search(template):
        return LintCheck("examples", technique, "warn", "Mentions an example but it isn't wrapped in XML tags.", tip)
    return LintCheck("examples", technique, "warn", "No examples found.", tip)


def check_placeholders(template: str, inputs_spec: dict[str, str]) -> LintCheck:
    technique = "Inputs interpolated"
    used = {name for name, _, _ in placeholder_spans(template)}
    declared = set(inputs_spec)
    missing = sorted(declared - used)
    unknown = sorted(used - declared)

    if unknown:
        return LintCheck(
            "placeholders", technique, "fail",
            f"Placeholders not declared in the project inputs: {', '.join(unknown)}.",
            "Add them to the input spec or fix the typo. Use {{ and }} for literal braces.",
        )  # fmt: skip
    if missing:
        return LintCheck(
            "placeholders", technique, "fail",
            f"Declared inputs never used: {', '.join(missing)}.",
            "Every test case input should reach the prompt, e.g. {" + missing[0] + "}.",
        )  # fmt: skip
    return LintCheck("placeholders", technique, "pass", "Every declared input is used.")


def check_output_format(template: str, prefill: str, output_format: OutputFormat) -> LintCheck:
    technique = "Output format specified"
    mentions = bool(_OUTPUT_FORMAT_HINT.search(template))
    if output_format != OutputFormat.none:
        if not prefill and output_format.value not in template.lower():
            return LintCheck(
                "output_format", technique, "warn",
                f"Project expects {output_format.value} output but the prompt doesn't say so.",
                "Ask for raw output only (no commentary) and consider a prefill like ```"
                + output_format.value + " with a ``` stop sequence.",
            )  # fmt: skip
        return LintCheck("output_format", technique, "pass", f"Prompt targets {output_format.value} output.")
    if mentions:
        return LintCheck("output_format", technique, "pass", "Prompt describes the expected output.")
    return LintCheck(
        "output_format", technique, "warn",
        "Prompt doesn't describe the output's shape.",
        "State the structure, length, or format you expect back.",
    )  # fmt: skip


_WEIGHTS = {"pass": 1.0, "warn": 0.5, "fail": 0.0}


def lint_prompt(
    template: str,
    inputs_spec: dict[str, str],
    output_format: OutputFormat = OutputFormat.none,
    prefill: str = "",
) -> LintReport:
    checks = [
        check_clear_and_direct(template),
        check_specific(template),
        check_xml_tags(template),
        check_examples(template),
        check_placeholders(template, inputs_spec),
        check_output_format(template, prefill, output_format),
    ]
    score = round(100 * sum(_WEIGHTS[c.status] for c in checks) / len(checks))
    return LintReport(score=score, checks=checks)


REVIEW_TEMPLATE = dedent(
    """
    Review the prompt template below against these prompt engineering techniques and suggest concrete improvements.

    <techniques>
    1. Be clear and direct: the first line uses an action verb and states the exact task.
    2. Be specific: guidelines listing desired output attributes (Type A) and, for complex tasks, steps to follow (Type B).
    3. Structure with XML tags: interpolated content is wrapped in descriptive tags.
    4. Provide examples: sample input + ideal output in tags, placed after the guidelines, with an explanation of why it's ideal; cover corner cases.
    </techniques>

    <task_description>
    {task_description}
    </task_description>

    <system_prompt>
    {system_prompt}
    </system_prompt>

    <prompt_template>
    {template}
    </prompt_template>

    Placeholders in curly braces are filled with test case inputs at runtime; keep them in any rewrite.

    Respond ONLY with a JSON object inside a ```json code block:
    ```json
    {{
        "summary": "one or two sentences on the prompt's overall quality",
        "suggestions": [{{"technique": "name", "issue": "what is missing", "fix": "specific change"}}],
        "improved_template": "the full rewritten template"
    }}
    ```
    """
)


def review_with_model(
    client: LLMClient,
    model: str,
    task_description: str,
    system_prompt: str,
    template: str,
) -> dict[str, Any]:
    prompt = render(
        REVIEW_TEMPLATE,
        {"task_description": task_description, "system_prompt": system_prompt or "(none)", "template": template},
    )
    text = client.chat(ChatRequest(model=model, messages=build_messages(prompt), temperature=0.3, max_tokens=4000))
    data = parse_json_response(text)
    if not isinstance(data, dict):
        raise ValueError("Review response was not a JSON object")
    return {
        "summary": str(data.get("summary", "")),
        "suggestions": [s for s in data.get("suggestions", []) if isinstance(s, dict)],
        "improved_template": str(data.get("improved_template", "")),
    }
