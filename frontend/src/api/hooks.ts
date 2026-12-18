import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";
import type { ProjectInput, PromptDraft, TestCaseInput } from "./types";

export const keys = {
  health: ["health"] as const,
  projects: ["projects"] as const,
  project: (id: number) => ["projects", id] as const,
  prompts: (id: number) => ["projects", id, "prompts"] as const,
  testCases: (id: number) => ["projects", id, "test-cases"] as const,
  runs: (id: number) => ["projects", id, "runs"] as const,
  run: (id: number, runId: number) => ["projects", id, "runs", runId] as const,
  compare: (id: number, runIds: number[]) => ["projects", id, "compare", ...runIds] as const,
};

const isActive = (status: string | undefined) => status === "pending" || status === "running";

export function useHealth() {
  return useQuery({ queryKey: keys.health, queryFn: api.health, staleTime: 60_000 });
}

export function useProjects() {
  return useQuery({ queryKey: keys.projects, queryFn: api.projects.list });
}

export function useProject(id: number) {
  return useQuery({ queryKey: keys.project(id), queryFn: () => api.projects.get(id) });
}

export function useCreateProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (data: ProjectInput) => api.projects.create(data),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.projects }),
  });
}

export function useUpdateProject(id: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<ProjectInput>) => api.projects.update(id, data),
    onSuccess: (project) => {
      client.setQueryData(keys.project(id), project);
      client.invalidateQueries({ queryKey: keys.projects, exact: true });
    },
  });
}

export function useDeleteProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.projects.remove(id),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.projects }),
  });
}

export function usePrompts(projectId: number) {
  return useQuery({ queryKey: keys.prompts(projectId), queryFn: () => api.prompts.list(projectId) });
}

export function useCreatePrompt(projectId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (data: PromptDraft) => api.prompts.create(projectId, data),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.project(projectId) }),
  });
}

export function useDeletePrompt(projectId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.prompts.remove(projectId, id),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.project(projectId) }),
  });
}

export function useTestCases(projectId: number) {
  return useQuery({ queryKey: keys.testCases(projectId), queryFn: () => api.testCases.list(projectId) });
}

function useInvalidateDataset(projectId: number) {
  const client = useQueryClient();
  return () => {
    client.invalidateQueries({ queryKey: keys.testCases(projectId) });
    client.invalidateQueries({ queryKey: keys.project(projectId), exact: true });
  };
}

export function useSaveTestCase(projectId: number) {
  const invalidate = useInvalidateDataset(projectId);
  return useMutation({
    mutationFn: ({ id, data }: { id?: number; data: TestCaseInput }) =>
      id ? api.testCases.update(projectId, id, data) : api.testCases.create(projectId, data),
    onSuccess: invalidate,
  });
}

export function useDeleteTestCase(projectId: number) {
  const invalidate = useInvalidateDataset(projectId);
  return useMutation({
    mutationFn: (id: number) => api.testCases.remove(projectId, id),
    onSuccess: invalidate,
  });
}

export function useImportTestCases(projectId: number) {
  const invalidate = useInvalidateDataset(projectId);
  return useMutation({
    mutationFn: (data: TestCaseInput[]) => api.testCases.import(projectId, data),
    onSuccess: invalidate,
  });
}

export function useGenerateTestCases(projectId: number) {
  const invalidate = useInvalidateDataset(projectId);
  return useMutation({
    mutationFn: (numCases: number) => api.testCases.generate(projectId, numCases),
    onSuccess: invalidate,
  });
}

export function useRuns(projectId: number) {
  return useQuery({
    queryKey: keys.runs(projectId),
    queryFn: () => api.runs.list(projectId),
    refetchInterval: (query) => (query.state.data?.some((run) => isActive(run.status)) ? 1500 : false),
  });
}

export function useRun(projectId: number, runId: number) {
  return useQuery({
    queryKey: keys.run(projectId, runId),
    queryFn: () => api.runs.get(projectId, runId),
    refetchInterval: (query) => (isActive(query.state.data?.status) ? 1500 : false),
  });
}

export function useStartRun(projectId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (promptVersionId: number) => api.runs.start(projectId, promptVersionId),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.project(projectId) }),
  });
}

export function useDeleteRun(projectId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.runs.remove(projectId, id),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.project(projectId) }),
  });
}

export function useCompare(projectId: number, runIds: number[]) {
  return useQuery({
    queryKey: keys.compare(projectId, runIds),
    queryFn: () => api.runs.compare(projectId, runIds),
    enabled: runIds.length >= 2,
  });
}
