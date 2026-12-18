# Prompt Eval

A web app for evaluating prompts with the workflow from Anthropic's prompt engineering course:

1. **Draft a prompt**: a template with `{input}` placeholders, plus an optional system prompt, prefill and stop sequences.
2. **Build a dataset**: generate test cases with Claude (diverse ideas first, then one case per idea), write them by hand, or import the `dataset.json` from the course notebook.
3. **Run the eval**: every test case is interpolated into the template, sent to Claude, and graded.
4. **Grade**:
   - **Model grader**: asks for strengths, weaknesses, reasoning and a 1–10 score. Mandatory criteria cap the score at 3.
   - **Code grader**: when the project expects JSON, Python or regex, a syntax check scores 10 or 0, and the final score is `(model + syntax) / 2`.
5. **Iterate and compare**: prompt versions can't be changed after saving, so every run stays reproducible. You can compare runs side by side, per test case, with deltas.

The prompt editor also has a **technique checklist** that updates as you type: clear and direct first line, specific guidelines, XML tags around inputs, examples, inputs used, and output format. An **AI review** button asks Claude to critique the prompt and suggest a rewrite.

![Prompt Eval in three steps: a meal-plan prompt is written while the technique checklist turns green, an eval run grades six test cases and the average score climbs to 8.3, and prompt v2 beats v1 by 2.5 points on every test case](docs/demo.svg)

## Stack

| | |
|---|---|
| Backend | Python 3.10+, FastAPI, SQLModel (SQLite), Anthropic or OpenAI SDK, pytest, Ruff |
| Frontend | React 19, TypeScript (strict), Vite, Tailwind v4, Radix UI (shadcn-style components), TanStack Query, Framer Motion, Biome, Vitest |

```
backend/
  app/
    routers/        HTTP layer (projects, prompts, test cases, runs)
    services/       templating, dataset generation, grading, code validators, linter, eval runner
    repositories/   database access
    llm/            Anthropic client + robust JSON parsing
    models.py       SQLModel tables
    schemas.py      request/response validation
  tests/            pytest with a fake LLM (no API calls)
frontend/
  src/
    api/            typed client + React Query hooks
    components/     UI primitives, prompt editor, lint panel
    pages/          projects, project tabs, run detail
```

## Run with Docker

```bash
cp backend/.env.example backend/.env   # then set your API key (see Configuration)
docker compose up --build -d
```

Open http://localhost:8080. To use a different port, run `APP_PORT=3000 docker compose up -d`.

- `frontend`: nginx serves the built React app and forwards `/api` to the backend.
- `backend`: FastAPI, not published on the host. The SQLite database is stored in the `prompt-eval-data` volume, so your data is kept when containers restart or are rebuilt.
- Logs: `docker compose logs -f backend`. Stop: `docker compose down`. Delete the database as well: `docker compose down -v`.
- After changing code, run `docker compose up --build -d` again.

## Local development


### Backend

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env        # then set your API key (see Configuration)
uvicorn app.main:app --reload --port 8000
```

API docs: http://localhost:8000/docs

### Frontend

```bash
cd frontend
npm install
npm run dev                  # http://localhost:5173 (proxies /api to :8000)
```

### Checks

```bash
cd backend && pytest && ruff check . && ruff format --check .
cd frontend && npm run typecheck && npm run lint && npm test && npm run build
```

The README animation, `docs/demo.svg`, is drawn by `frontend/scripts/make-readme-svg.ts`. To redraw it after changing the script, run `cd frontend && npm run readme:svg` (Node 22.18 or later). The prompt, test cases and scores in it are made up.

## Configuration (`backend/.env`)

| Variable | Default | Purpose |
|---|---|---|
| `LLM_PROVIDER` | `anthropic` | `anthropic` or `openai`. Used for every call: the prompt under test, generation, review and grading |
| `ANTHROPIC_API_KEY` | none | Required when the provider is `anthropic` |
| `OPENAI_API_KEY` | none | Required when the provider is `openai` |
| `OPENAI_BASE_URL` | none | Optional OpenAI-compatible endpoint (Azure, OpenRouter, Ollama at `http://localhost:11434/v1`, ...) |
| `DEFAULT_MODEL` | provider default | Model for the prompt under test (each version can override it) |
| `GENERATOR_MODEL` | provider default | Dataset generation and AI review |
| `GRADER_MODEL` | provider default | Model grader |
| `MAX_CONCURRENT_TASKS` | `3` | Parallel API calls. Raise it carefully because of rate limits |
| `PASS_THRESHOLD` | `7` | Lowest score that counts as a pass |
| `DATABASE_URL` | `sqlite:///./prompt_eval.db` | SQLAlchemy URL |

Provider defaults: `claude-haiku-4-5` for Anthropic and `gpt-5-mini` for OpenAI. When you switch providers, clear any model variables set for the old one.

### Using OpenAI

```env
LLM_PROVIDER=openai
OPENAI_API_KEY=sk-...
DEFAULT_MODEL=
GENERATOR_MODEL=
GRADER_MODEL=
```

Differences from Anthropic:

- **Temperature and stop sequences** are sent, but if the model rejects them (GPT-5 reasoning models do), the call is retried without them.
- **Prefill** isn't supported by Chat Completions, so it's emulated: the model is told to begin with the prefill text, and that text is then removed from the reply.
- **Reasoning models** spend part of `max tokens` on reasoning. If a prompt version's output comes back empty, raise its max tokens.

### Anthropic

Anthropic SDK 2.x no longer accepts `temperature`, so the app doesn't send it to Anthropic. The temperature field only affects OpenAI.

## Notes

- **JSON from the model**: the course uses assistant prefill (```` ```json ````) with a ```` ``` ```` stop sequence. Newer models don't all support prefill, so the app's own generator, grader and reviewer ask for a fenced JSON block and parse it defensively. For the prompt *you* are testing, prefill and stop sequences are still available under "Model, prefill & stop sequences".
- **Runs run in the background** on the API server and the UI polls for progress. If the server restarts mid-run, that run is marked as failed on startup.
- **Failed test cases** (API error or unparseable grade) are recorded with the error and scored 0. They don't abort the run.
- **Results keep a snapshot** of their test case, so editing or deleting the dataset later doesn't change old runs.
