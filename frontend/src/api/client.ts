import type {
  CompareResponse,
  Health,
  LintReport,
  Project,
  ProjectInput,
  PromptDraft,
  PromptVersion,
  ReviewResponse,
  Run,
  RunDetail,
  TestCase,
  TestCaseInput,
} from "./types";

const BASE_URL = import.meta.env.VITE_API_URL ?? "";

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function describeError(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
      return detail
        .map((item: { loc?: unknown[]; msg?: string }) => `${item.loc?.at(-1) ?? ""}: ${item.msg}`)
        .join("; ");
    }
  }
  return fallback;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init.headers },
  });
  if (response.status === 204) return undefined as T;

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(describeError(body, response.statusText), response.status);
  return body as T;
}

const json = (data: unknown): RequestInit => ({ body: JSON.stringify(data) });
const post = (data: unknown): RequestInit => ({ method: "POST", ...json(data) });

export const api = {
  health: () => request<Health>("/api/health"),

  projects: {
    list: () => request<Project[]>("/api/projects"),
    get: (id: number) => request<Project>(`/api/projects/${id}`),
    create: (data: ProjectInput) => request<Project>("/api/projects", post(data)),
    update: (id: number, data: Partial<ProjectInput>) =>
      request<Project>(`/api/projects/${id}`, { method: "PATCH", ...json(data) }),
    remove: (id: number) => request<void>(`/api/projects/${id}`, { method: "DELETE" }),
    lint: (id: number, template: string, prefill: string) =>
      request<LintReport>(`/api/projects/${id}/lint`, post({ template, prefill })),
    review: (id: number, template: string, systemPrompt: string) =>
      request<ReviewResponse>(`/api/projects/${id}/review`, post({ template, system_prompt: systemPrompt })),
  },

  prompts: {
    list: (projectId: number) => request<PromptVersion[]>(`/api/projects/${projectId}/prompts`),
    create: (projectId: number, data: PromptDraft) =>
      request<PromptVersion>(`/api/projects/${projectId}/prompts`, post(data)),
    update: (projectId: number, id: number, data: { label?: string; notes?: string }) =>
      request<PromptVersion>(`/api/projects/${projectId}/prompts/${id}`, { method: "PATCH", ...json(data) }),
    remove: (projectId: number, id: number) =>
      request<void>(`/api/projects/${projectId}/prompts/${id}`, { method: "DELETE" }),
    playground: (projectId: number, prompt: PromptDraft, promptInputs: Record<string, string>) =>
      request<{ rendered_prompt: string; output: string }>(
        `/api/projects/${projectId}/prompts/playground`,
        post({ prompt, prompt_inputs: promptInputs }),
      ),
  },

  testCases: {
    list: (projectId: number) => request<TestCase[]>(`/api/projects/${projectId}/test-cases`),
    create: (projectId: number, data: TestCaseInput) =>
      request<TestCase>(`/api/projects/${projectId}/test-cases`, post(data)),
    update: (projectId: number, id: number, data: TestCaseInput) =>
      request<TestCase>(`/api/projects/${projectId}/test-cases/${id}`, { method: "PUT", ...json(data) }),
    remove: (projectId: number, id: number) =>
      request<void>(`/api/projects/${projectId}/test-cases/${id}`, { method: "DELETE" }),
    import: (projectId: number, data: TestCaseInput[]) =>
      request<TestCase[]>(`/api/projects/${projectId}/test-cases/import`, post(data)),
    generate: (projectId: number, numCases: number) =>
      request<{ created: TestCase[]; errors: string[] }>(
        `/api/projects/${projectId}/test-cases/generate`,
        post({ num_cases: numCases }),
      ),
  },

  runs: {
    list: (projectId: number) => request<Run[]>(`/api/projects/${projectId}/runs`),
    get: (projectId: number, id: number) => request<RunDetail>(`/api/projects/${projectId}/runs/${id}`),
    start: (projectId: number, promptVersionId: number) =>
      request<Run>(`/api/projects/${projectId}/runs`, post({ prompt_version_id: promptVersionId })),
    remove: (projectId: number, id: number) =>
      request<void>(`/api/projects/${projectId}/runs/${id}`, { method: "DELETE" }),
    compare: (projectId: number, runIds: number[]) => {
      const query = runIds.map((id) => `run_ids=${id}`).join("&");
      return request<CompareResponse>(`/api/projects/${projectId}/runs/compare?${query}`);
    },
  },
};
