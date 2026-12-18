export type OutputFormat = "none" | "json" | "python" | "regex";
export type RunStatus = "pending" | "running" | "completed" | "failed";

export interface Project {
  id: number;
  name: string;
  task_description: string;
  inputs_spec: Record<string, string>;
  extra_criteria: string;
  output_format: OutputFormat;
  created_at: string;
  prompt_count: number;
  test_case_count: number;
  run_count: number;
  best_score: number | null;
}

export type ProjectInput = Pick<
  Project,
  "name" | "task_description" | "inputs_spec" | "extra_criteria" | "output_format"
>;

export interface PromptDraft {
  label: string;
  notes: string;
  system_prompt: string;
  template: string;
  prefill: string;
  stop_sequences: string[];
  model: string;
  temperature: number;
  max_tokens: number;
}

export interface PromptVersion extends PromptDraft {
  id: number;
  project_id: number;
  version: number;
  created_at: string;
  latest_score: number | null;
}

export interface TestCaseInput {
  scenario: string;
  prompt_inputs: Record<string, string>;
  solution_criteria: string[];
}

export interface TestCase extends TestCaseInput {
  id: number;
  project_id: number;
  created_at: string;
}

export interface Run {
  id: number;
  project_id: number;
  prompt_version_id: number;
  prompt_version: number | null;
  prompt_label: string;
  status: RunStatus;
  model: string;
  grader_model: string;
  total: number;
  completed: number;
  average_score: number | null;
  pass_rate: number | null;
  error: string | null;
  created_at: string;
  finished_at: string | null;
}

export interface EvalResult {
  id: number;
  run_id: number;
  test_case_id: number | null;
  test_case_snapshot: TestCaseInput & { id?: number };
  rendered_prompt: string;
  output: string;
  model_score: number | null;
  syntax_score: number | null;
  score: number;
  strengths: string[];
  weaknesses: string[];
  reasoning: string;
  error: string | null;
  duration_ms: number;
}

export interface RunDetail extends Run {
  results: EvalResult[];
}

export interface CompareResponse {
  runs: Run[];
  rows: { test_case_id: number | null; scenario: string; scores: Record<string, number | null> }[];
}

export type LintStatus = "pass" | "warn" | "fail";

export interface LintReport {
  score: number;
  checks: { id: string; technique: string; status: LintStatus; message: string; tip: string }[];
}

export interface ReviewResponse {
  summary: string;
  suggestions: { technique?: string; issue?: string; fix?: string }[];
  improved_template: string;
}

export interface Health {
  status: string;
  provider: "anthropic" | "openai";
  api_key_configured: boolean;
  default_model: string;
  grader_model: string;
  generator_model: string;
  pass_threshold: number;
}
