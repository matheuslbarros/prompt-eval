import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ChevronDown, Download } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useHealth, useRun } from "@/api/hooks";
import type { EvalResult } from "@/api/types";
import { ErrorMessage, LoadingBlock } from "@/components/feedback";
import { ScoreBadge, ScoreBar, Stat } from "@/components/score";
import { RunStatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn, downloadJson, formatDate, formatScore } from "@/lib/utils";

type SortKey = "order" | "score-asc" | "score-desc";

export function RunPage() {
  const params = useParams();
  const projectId = Number(params.projectId);
  const runId = Number(params.runId);
  const { data: run, isLoading, error } = useRun(projectId, runId);
  const { data: health } = useHealth();
  const [sort, setSort] = useState<SortKey>("score-asc");

  if (isLoading) return <LoadingBlock />;
  if (error || !run) return <ErrorMessage error={error ?? "Run not found"} />;

  const progress = run.total ? Math.round((run.completed / run.total) * 100) : 0;
  const results = [...run.results].sort((a, b) =>
    sort === "order" ? a.id - b.id : sort === "score-asc" ? a.score - b.score : b.score - a.score,
  );
  const failed = run.results.filter((r) => r.error).length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link
          to={`/projects/${projectId}?tab=runs`}
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3" /> Back to runs
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">Run #{run.id}</h1>
            <Badge tone="primary">v{run.prompt_version ?? "?"}</Badge>
            {run.prompt_label && <span className="text-sm text-muted-foreground">{run.prompt_label}</span>}
            <RunStatusBadge status={run.status} progress={`${run.completed}/${run.total}`} />
          </div>
          <Button variant="secondary" size="sm" onClick={() => downloadJson(`run_${run.id}.json`, run)}>
            <Download /> Export JSON
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {formatDate(run.created_at)} · model <span className="font-mono">{run.model}</span> · grader{" "}
          <span className="font-mono">{run.grader_model}</span>
        </p>
      </div>

      {(run.status === "running" || run.status === "pending") && (
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <motion.div
            className="h-full bg-primary"
            animate={{ width: `${progress}%` }}
            transition={{ duration: 0.4 }}
          />
        </div>
      )}
      <ErrorMessage error={run.error} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Average score" value={`${formatScore(run.average_score)} / 10`} />
        <Stat
          label={`Pass rate (≥ ${health?.pass_threshold ?? 7})`}
          value={run.pass_rate === null ? "—" : `${run.pass_rate}%`}
        />
        <Stat label="Test cases" value={`${run.completed}/${run.total}`} />
        <Stat label="Errors" value={failed} sub={failed ? "scored as 0" : undefined} />
      </div>

      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Results</p>
        <div className="flex gap-1">
          {(
            [
              ["score-asc", "Worst first"],
              ["score-desc", "Best first"],
              ["order", "Completion order"],
            ] as const
          ).map(([key, label]) => (
            <Button
              key={key}
              size="sm"
              variant={sort === key ? "secondary" : "ghost"}
              onClick={() => setSort(key)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        {results.map((result) => (
          <ResultCard key={result.id} result={result} />
        ))}
      </div>
    </div>
  );
}

function ResultCard({ result }: { result: EvalResult }) {
  const [open, setOpen] = useState(false);
  const snapshot = result.test_case_snapshot;

  return (
    <Card className={cn("overflow-hidden", result.error && "border-destructive/40")}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-4 p-4 text-left transition-colors hover:bg-accent/30 cursor-pointer"
      >
        <ScoreBadge score={result.score} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{snapshot.scenario || "Test case"}</p>
          <p className="truncate text-xs text-muted-foreground">{result.error ?? result.reasoning}</p>
        </div>
        <ScoreBar score={result.score} className="hidden w-24 sm:block" />
        <ChevronDown
          className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="grid gap-4 border-t border-border p-4 lg:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-4">
                <Section title="Inputs">
                  <dl className="flex flex-col gap-1.5">
                    {Object.entries(snapshot.prompt_inputs ?? {}).map(([key, value]) => (
                      <div key={key} className="text-xs">
                        <dt className="font-mono text-primary/90">{key}</dt>
                        <dd className="whitespace-pre-wrap text-muted-foreground">{String(value)}</dd>
                      </div>
                    ))}
                  </dl>
                </Section>
                <Section title="Solution criteria">
                  <ul className="list-inside list-disc text-xs text-muted-foreground">
                    {(snapshot.solution_criteria ?? []).map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                </Section>
                <Section title="Grade">
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Badge>model {formatScore(result.model_score)}</Badge>
                    {result.syntax_score !== null && (
                      <Badge tone={result.syntax_score === 10 ? "success" : "danger"}>
                        syntax {formatScore(result.syntax_score)}
                      </Badge>
                    )}
                    <Badge>{(result.duration_ms / 1000).toFixed(1)}s</Badge>
                  </div>
                  {result.reasoning && (
                    <p className="mt-2 text-xs text-muted-foreground">{result.reasoning}</p>
                  )}
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <ul className="flex flex-col gap-1 text-xs">
                      {result.strengths.map((s) => (
                        <li key={s} className="text-success">
                          + {s}
                        </li>
                      ))}
                    </ul>
                    <ul className="flex flex-col gap-1 text-xs">
                      {result.weaknesses.map((w) => (
                        <li key={w} className="text-warning">
                          − {w}
                        </li>
                      ))}
                    </ul>
                  </div>
                </Section>
              </div>
              <div className="flex min-w-0 flex-col gap-4">
                <Section title="Output">
                  <pre className="max-h-[28rem] overflow-auto whitespace-pre-wrap rounded-md bg-muted/50 p-3 font-mono text-xs">
                    {result.output || "(no output)"}
                  </pre>
                </Section>
                <details className="text-xs">
                  <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                    Rendered prompt
                  </summary>
                  <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-muted/30 p-3 font-mono text-muted-foreground">
                    {result.rendered_prompt}
                  </pre>
                </details>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>
      {children}
    </section>
  );
}
