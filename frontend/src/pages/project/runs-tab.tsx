import { FlaskConical, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { useDeleteRun, useRuns } from "@/api/hooks";
import type { Project } from "@/api/types";
import { EmptyState, LoadingBlock } from "@/components/feedback";
import { ScoreBadge, ScoreBar } from "@/components/score";
import { RunStatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";

export function RunsTab({ project }: { project: Project }) {
  const { data: runs, isLoading } = useRuns(project.id);
  const deleteRun = useDeleteRun(project.id);

  if (isLoading || !runs) return <LoadingBlock />;
  if (runs.length === 0) {
    return (
      <EmptyState
        icon={<FlaskConical />}
        title="No runs yet"
        description="Save a prompt version and run it against the dataset to get an objective score."
      />
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-4 py-2.5 font-medium">Run</th>
            <th className="px-4 py-2.5 font-medium">Prompt</th>
            <th className="px-4 py-2.5 font-medium">Status</th>
            <th className="w-48 px-4 py-2.5 font-medium">Avg score</th>
            <th className="px-4 py-2.5 font-medium">Pass rate</th>
            <th className="px-4 py-2.5 font-medium">Started</th>
            <th className="px-2 py-2.5" />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {runs.map((run) => (
            <tr key={run.id} className="transition-colors hover:bg-accent/40">
              <td className="px-4 py-3">
                <Link
                  to={`/projects/${project.id}/runs/${run.id}`}
                  className="font-medium hover:text-primary"
                >
                  #{run.id}
                </Link>
              </td>
              <td className="px-4 py-3">
                <span className="font-medium">v{run.prompt_version ?? "?"}</span>
                {run.prompt_label && <span className="ml-2 text-muted-foreground">{run.prompt_label}</span>}
              </td>
              <td className="px-4 py-3">
                <RunStatusBadge status={run.status} progress={`${run.completed}/${run.total}`} />
              </td>
              <td className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <ScoreBadge score={run.average_score} />
                  <ScoreBar score={run.average_score} className="w-20" />
                </div>
              </td>
              <td className="px-4 py-3 tabular-nums">{run.pass_rate === null ? "—" : `${run.pass_rate}%`}</td>
              <td className="px-4 py-3 text-muted-foreground">{formatDate(run.created_at)}</td>
              <td className="px-2 py-3">
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Delete run"
                  onClick={() => confirm(`Delete run #${run.id}?`) && deleteRun.mutate(run.id)}
                >
                  <Trash2 />
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
