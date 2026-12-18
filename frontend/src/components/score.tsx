import { cn, formatScore, scoreTone } from "@/lib/utils";

const toneClasses = {
  high: "bg-success/15 text-success",
  medium: "bg-warning/15 text-warning",
  low: "bg-destructive/15 text-destructive",
  none: "bg-muted text-muted-foreground",
} as const;

const barClasses = {
  high: "bg-success",
  medium: "bg-warning",
  low: "bg-destructive",
  none: "bg-muted",
} as const;

export function ScoreBadge({ score, className }: { score: number | null | undefined; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex min-w-11 justify-center rounded-md px-2 py-0.5 text-sm font-semibold tabular-nums",
        toneClasses[scoreTone(score)],
        className,
      )}
    >
      {formatScore(score)}
    </span>
  );
}

export function ScoreBar({ score, className }: { score: number | null | undefined; className?: string }) {
  const width = score ? Math.max(2, (score / 10) * 100) : 0;
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}>
      <div
        className={cn("h-full rounded-full transition-all", barClasses[scoreTone(score)])}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}
