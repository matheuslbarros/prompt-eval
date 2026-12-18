import { FileText, Play, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useDeletePrompt, usePrompts, useStartRun, useTestCases } from "@/api/hooks";
import type { Project } from "@/api/types";
import { EmptyState, ErrorMessage, LoadingBlock, Spinner } from "@/components/feedback";
import { PromptEditor } from "@/components/prompt-editor";
import { ScoreBadge } from "@/components/score";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Selection = number | "new" | null;

export function PromptsTab({ project }: { project: Project }) {
  const { data: prompts, isLoading } = usePrompts(project.id);
  const { data: testCases = [] } = useTestCases(project.id);
  const deletePrompt = useDeletePrompt(project.id);
  const startRun = useStartRun(project.id);
  const navigate = useNavigate();
  const [selection, setSelection] = useState<Selection>(null);

  if (isLoading || !prompts) return <LoadingBlock />;

  // Default to the latest version, or a fresh draft when there are none
  const effective: Selection = selection ?? prompts[0]?.id ?? "new";
  const base = typeof effective === "number" ? (prompts.find((p) => p.id === effective) ?? null) : null;
  const nextVersion = (prompts[0]?.version ?? 0) + 1;

  function runEval(promptId: number) {
    startRun.mutate(promptId, {
      onSuccess: (run) => navigate(`/projects/${project.id}/runs/${run.id}`),
    });
  }

  return (
    <div className="grid gap-6 md:grid-cols-[220px_minmax(0,1fr)]">
      <div className="flex flex-col gap-2">
        <Button
          variant={effective === "new" ? "default" : "secondary"}
          size="sm"
          onClick={() => setSelection("new")}
        >
          <Plus /> Blank prompt
        </Button>
        {prompts.length === 0 && (
          <p className="px-1 pt-2 text-xs text-muted-foreground">No versions yet. Save your first draft.</p>
        )}
        <ul className="flex flex-col gap-1">
          {prompts.map((prompt) => (
            <li key={prompt.id}>
              <div
                className={cn(
                  "group flex items-center gap-2 rounded-md border px-2.5 py-2 transition-colors",
                  effective === prompt.id
                    ? "border-primary/50 bg-primary/5"
                    : "border-transparent hover:bg-accent",
                )}
              >
                <button
                  type="button"
                  onClick={() => setSelection(prompt.id)}
                  className="flex min-w-0 flex-1 flex-col items-start text-left cursor-pointer"
                >
                  <span className="text-sm font-medium">v{prompt.version}</span>
                  <span className="w-full truncate text-xs text-muted-foreground">
                    {prompt.label || "untitled"}
                  </span>
                </button>
                <ScoreBadge score={prompt.latest_score} className="min-w-9 text-xs" />
              </div>
              {effective === prompt.id && (
                <div className="flex gap-1 px-1 pt-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={startRun.isPending || testCases.length === 0}
                    onClick={() => runEval(prompt.id)}
                    title={testCases.length === 0 ? "Add test cases first" : "Run eval on this version"}
                  >
                    {startRun.isPending ? <Spinner /> : <Play />} Run
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      if (confirm(`Delete v${prompt.version} and its runs?`)) {
                        deletePrompt.mutate(prompt.id, { onSuccess: () => setSelection(null) });
                      }
                    }}
                  >
                    <Trash2 /> Delete
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
        <ErrorMessage error={startRun.error} />
      </div>

      <div className="min-w-0">
        {Object.keys(project.inputs_spec).length === 0 && (
          <div className="mb-4">
            <EmptyState
              icon={<FileText />}
              title="No inputs declared"
              description="Add prompt inputs in Settings so test cases can be interpolated into your template."
            />
          </div>
        )}
        <PromptEditor
          key={String(effective)}
          project={project}
          base={base}
          nextVersion={nextVersion}
          testCases={testCases}
          onSaved={(prompt, run) => {
            setSelection(prompt.id);
            if (run) navigate(`/projects/${project.id}/runs/${run.id}`);
          }}
        />
      </div>
    </div>
  );
}
