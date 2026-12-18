import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, CircleAlert, CircleX } from "lucide-react";
import { api } from "@/api/client";
import type { LintStatus } from "@/api/types";
import { useDebounced } from "@/hooks/use-debounced";
import { cn } from "@/lib/utils";
import { Spinner } from "./feedback";

const statusIcon: Record<LintStatus, React.ReactNode> = {
  pass: <CheckCircle2 className="size-4 text-success" />,
  warn: <CircleAlert className="size-4 text-warning" />,
  fail: <CircleX className="size-4 text-destructive" />,
};

export function LintPanel({
  projectId,
  template,
  prefill,
}: {
  projectId: number;
  template: string;
  prefill: string;
}) {
  const debouncedTemplate = useDebounced(template);
  const debouncedPrefill = useDebounced(prefill);
  const { data, isFetching } = useQuery({
    queryKey: ["lint", projectId, debouncedTemplate, debouncedPrefill],
    queryFn: () => api.projects.lint(projectId, debouncedTemplate, debouncedPrefill),
    enabled: debouncedTemplate.trim().length > 0,
    placeholderData: (previous) => previous,
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Technique checklist</p>
        <div className="flex items-center gap-2">
          {isFetching && <Spinner className="size-3 text-muted-foreground" />}
          {data && (
            <span
              className={cn(
                "text-sm font-semibold tabular-nums",
                data.score >= 80 ? "text-success" : data.score >= 50 ? "text-warning" : "text-destructive",
              )}
            >
              {data.score}%
            </span>
          )}
        </div>
      </div>
      {!data && <p className="text-sm text-muted-foreground">Start typing a template to check it.</p>}
      <ul className="flex flex-col gap-2.5">
        {data?.checks.map((check) => (
          <li key={check.id} className="flex gap-2.5">
            <span className="mt-0.5">{statusIcon[check.status]}</span>
            <div className="min-w-0">
              <p className="text-sm font-medium">{check.technique}</p>
              <p className="text-xs text-muted-foreground">{check.message}</p>
              {check.status !== "pass" && check.tip && (
                <p className="mt-0.5 text-xs text-primary/90">{check.tip}</p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
