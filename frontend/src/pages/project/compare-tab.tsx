import { GitCompare } from "lucide-react";
import { useState } from "react";
import { useCompare, useRuns } from "@/api/hooks";
import type { Project, Run } from "@/api/types";
import { EmptyState, ErrorMessage, LoadingBlock } from "@/components/feedback";
import { ScoreBadge } from "@/components/score";
import { Card } from "@/components/ui/card";
import { cn, formatScore, scoreTone } from "@/lib/utils";

const barTone = {
  high: "bg-success",
  medium: "bg-warning",
  low: "bg-destructive",
  none: "bg-muted",
} as const;

function defaultSelection(runs: Run[]): number[] {
  // Latest completed run per prompt version, oldest version first, last 4 versions
  const latestByVersion = new Map<number, Run>();
  for (const run of runs) {
    if (run.status === "completed" && !latestByVersion.has(run.prompt_version_id)) {
      latestByVersion.set(run.prompt_version_id, run);
    }
  }
  return [...latestByVersion.values()]
    .sort((a, b) => (a.prompt_version ?? 0) - (b.prompt_version ?? 0))
    .slice(-4)
    .map((run) => run.id);
}

const runName = (run: Run) => `v${run.prompt_version ?? "?"} · #${run.id}`;

export function CompareTab({ project }: { project: Project }) {
  const { data: runs, isLoading } = useRuns(project.id);
  const [picked, setPicked] = useState<number[] | null>(null);
  const completed = (runs ?? []).filter((run) => run.status === "completed");
  const selected = picked ?? defaultSelection(completed);
  const ordered = completed.filter((run) => selected.includes(run.id)).reverse();
  const orderedIds = ordered.map((run) => run.id);
  const { data, error, isLoading: comparing } = useCompare(project.id, orderedIds);

  if (isLoading) return <LoadingBlock />;
  if (completed.length < 2) {
    return (
      <EmptyState
        icon={<GitCompare />}
        title="Need at least two completed runs"
        description="Run two prompt versions against the same dataset to see what each change did to the score."
      />
    );
  }

  const toggle = (id: number) =>
    setPicked(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  return (
    <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
      <Card className="flex flex-col gap-2 self-start p-4">
        <p className="text-sm font-semibold">Runs</p>
        <ul className="flex max-h-[60vh] flex-col gap-1 overflow-y-auto">
          {completed.map((run) => (
            <li key={run.id}>
              <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent">
                <input
                  type="checkbox"
                  className="accent-(--primary)"
                  checked={selected.includes(run.id)}
                  onChange={() => toggle(run.id)}
                />
                <span className="flex-1 truncate">
                  {runName(run)}
                  {run.prompt_label && <span className="text-muted-foreground"> {run.prompt_label}</span>}
                </span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {formatScore(run.average_score)}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </Card>

      <div className="flex min-w-0 flex-col gap-6">
        {orderedIds.length < 2 && <p className="text-sm text-muted-foreground">Select at least two runs.</p>}
        <ErrorMessage error={error} />
        {comparing && orderedIds.length >= 2 && <LoadingBlock label="Comparing…" />}

        {data && orderedIds.length >= 2 && (
          <>
            <Card className="p-5">
              <p className="mb-4 text-sm font-semibold">Average score by run</p>
              <div className="flex h-48 items-end gap-4">
                {data.runs.map((run) => (
                  <div key={run.id} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                    <span className="text-sm font-semibold tabular-nums">
                      {formatScore(run.average_score)}
                    </span>
                    <div
                      className={cn(
                        "w-full max-w-16 rounded-t-md transition-all",
                        barTone[scoreTone(run.average_score)],
                      )}
                      style={{ height: `${((run.average_score ?? 0) / 10) * 100}%` }}
                    />
                    <span className="text-center text-xs text-muted-foreground">{runName(run)}</span>
                  </div>
                ))}
              </div>
            </Card>

            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Test case</th>
                    {data.runs.map((run) => (
                      <th key={run.id} className="px-3 py-2.5 text-center font-medium">
                        {runName(run)}
                      </th>
                    ))}
                    <th className="px-3 py-2.5 text-center font-medium">Δ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.rows.map((row, index) => {
                    const scores = data.runs.map((run) => row.scores[String(run.id)] ?? null);
                    const first = scores[0];
                    const last = scores.at(-1);
                    const delta = first != null && last != null ? last - first : null;
                    return (
                      <tr key={row.test_case_id ?? `row-${index}`}>
                        <td className="max-w-xs px-4 py-2.5 text-xs">
                          {row.scenario || `Case ${index + 1}`}
                        </td>
                        {scores.map((score, i) => (
                          <td key={data.runs[i]?.id} className="px-3 py-2.5 text-center">
                            <ScoreBadge score={score} className="text-xs" />
                          </td>
                        ))}
                        <td
                          className={cn(
                            "px-3 py-2.5 text-center text-xs font-semibold tabular-nums",
                            delta === null || delta === 0
                              ? "text-muted-foreground"
                              : delta > 0
                                ? "text-success"
                                : "text-destructive",
                          )}
                        >
                          {delta === null ? "—" : `${delta > 0 ? "+" : ""}${delta.toFixed(1)}`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
