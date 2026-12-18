import concurrent.futures
from textwrap import dedent
from typing import Any

from app.llm.client import ChatRequest, LLMClient, build_messages, parse_json_response
from app.services.templating import render

IDEAS_SYSTEM = "You are a test scenario designer specialized in creating diverse, unique testing scenarios."
CASE_SYSTEM = "You are a test case creator specializing in designing evaluation scenarios."

IDEAS_TEMPLATE = dedent(
    """
    Generate {num_cases} unique, diverse ideas for testing a prompt that accomplishes this task:

    <task_description>
    {task_description}
    </task_description>

    The prompt will receive the following inputs:
    <prompt_inputs>
    {prompt_inputs}
    </prompt_inputs>

    Each idea should represent a distinct scenario or example that tests different aspects of the task.
    Include realistic corner cases (ambiguous, minimal, or unusual inputs) alongside typical ones.

    Ensure each idea is:
    - Clearly distinct from the others
    - Relevant to the task description
    - Specific enough to guide generation of a full test case
    - Quick to solve without extensive computation or multi-step processing
    - Solvable with no more than 400 tokens of output

    Output format: respond ONLY with a JSON array of short strings inside a ```json code block.
    Example:
    ```json
    [
        "Testing with technical computer science terminology",
        "Testing with medical research findings"
    ]
    ```

    Remember, generate exactly {num_cases} ideas.
    """
)

CASE_TEMPLATE = dedent(
    """
    Generate a single detailed test case for a prompt evaluation based on:

    <task_description>
    {task_description}
    </task_description>

    <specific_idea>
    {idea}
    </specific_idea>

    <allowed_input_keys>
    {allowed_keys}
    </allowed_input_keys>

    Output format: respond ONLY with JSON inside a ```json code block, shaped like:
    ```json
    {{
        "prompt_inputs": {{
        {example_prompt_inputs}
        }},
        "solution_criteria": ["criterion 1", "criterion 2"]
    }}
    ```

    IMPORTANT REQUIREMENTS:
    - You MUST ONLY use these exact input keys in prompt_inputs: {allowed_keys}
    - All keys listed in allowed_input_keys must be included, with string values
    - Make the test case realistic and practically useful
    - solution_criteria: 1 to 4 concise, measurable items
    - The criteria should ONLY address the direct requirements of the task description and the generated prompt_inputs
    - Avoid over-specifying criteria with requirements that go beyond the core task
    - Solvable with no more than 400 tokens of output
    - DO NOT include any fields beyond those specified in the output format

    Here's an example of a sample input with an ideal output:
    <sample_input>
    <sample_task_description>Extract topics out of a passage of text</sample_task_description>
    <sample_specific_idea>Testing with a text that contains multiple nested topics and subtopics</sample_specific_idea>
    <sample_allowed_input_keys>"content"</sample_allowed_input_keys>
    </sample_input>
    <ideal_output>
    ```json
    {{
        "prompt_inputs": {{
            "content": "The transition to renewable energy encompasses numerous interdependent dimensions. Solar photovoltaic costs declined by 89% while wind turbines gained 35% efficiency in low-wind conditions."
        }},
        "solution_criteria": ["Includes all topics mentioned"]
    }}
    ```
    </ideal_output>
    This is an ideal output because the solution criteria are concise and don't ask for anything outside the scope of the task description.
    """
)


def _format_inputs_spec(inputs_spec: dict[str, str], line_template: str) -> str:
    lines = []
    for key, description in inputs_spec.items():
        lines.append(line_template.format(key=key, description=description.replace("\n", " ")))
    return "\n".join(lines)


def generate_ideas(
    client: LLMClient,
    model: str,
    task_description: str,
    inputs_spec: dict[str, str],
    num_cases: int,
) -> list[str]:
    prompt = render(
        IDEAS_TEMPLATE,
        {
            "num_cases": num_cases,
            "task_description": task_description,
            "prompt_inputs": _format_inputs_spec(inputs_spec, '"{key}": str  # {description}'),
        },
    )
    text = client.chat(
        ChatRequest(
            model=model,
            system=IDEAS_SYSTEM,
            messages=build_messages(prompt),
            temperature=1.0,
            max_tokens=4000,
        )
    )
    ideas = parse_json_response(text)
    if not isinstance(ideas, list):
        raise ValueError("Expected a JSON array of ideas")
    return [str(idea) for idea in ideas][:num_cases]


def generate_test_case(
    client: LLMClient,
    model: str,
    task_description: str,
    inputs_spec: dict[str, str],
    idea: str,
) -> dict[str, Any]:
    allowed_keys = ", ".join(f'"{key}"' for key in inputs_spec)
    prompt = render(
        CASE_TEMPLATE,
        {
            "task_description": task_description,
            "idea": idea,
            "allowed_keys": allowed_keys,
            "example_prompt_inputs": _format_inputs_spec(inputs_spec, '"{key}": "EXAMPLE_VALUE",  // {description}'),
        },
    )
    text = client.chat(
        ChatRequest(
            model=model,
            system=CASE_SYSTEM,
            messages=build_messages(prompt),
            temperature=0.7,
            max_tokens=4000,
        )
    )
    data = parse_json_response(text)
    raw_inputs = data.get("prompt_inputs", {}) if isinstance(data, dict) else {}
    criteria = data.get("solution_criteria", []) if isinstance(data, dict) else []

    return {
        "scenario": idea,
        # Keep only declared keys and make sure every declared key exists
        "prompt_inputs": {key: str(raw_inputs.get(key, "")) for key in inputs_spec},
        "solution_criteria": [str(item) for item in criteria][:4],
    }


def generate_dataset(
    client: LLMClient,
    model: str,
    task_description: str,
    inputs_spec: dict[str, str],
    num_cases: int,
    max_workers: int,
) -> tuple[list[dict[str, Any]], list[str]]:
    """Two-step generation from the course: diverse ideas first, then one case per idea.

    Returns (test_cases, errors).
    """
    ideas = generate_ideas(client, model, task_description, inputs_spec, num_cases)
    cases: list[dict[str, Any]] = []
    errors: list[str] = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, max_workers)) as executor:
        futures = [
            executor.submit(generate_test_case, client, model, task_description, inputs_spec, idea) for idea in ideas
        ]
        for future in concurrent.futures.as_completed(futures):
            try:
                cases.append(future.result())
            except Exception as error:  # one bad case should not sink the batch
                errors.append(str(error))

    return cases, errors
