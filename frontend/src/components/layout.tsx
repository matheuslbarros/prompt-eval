import { Activity, KeyRound } from "lucide-react";
import { Link, Outlet } from "react-router-dom";
import { useHealth } from "@/api/hooks";
import { Badge } from "./ui/badge";

export function Layout() {
  const { data: health, isError } = useHealth();

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Activity className="size-4" />
            </span>
            Prompt Eval
          </Link>
          {isError && <Badge tone="danger">API offline</Badge>}
          {health && !health.api_key_configured && (
            <Badge tone="warning">
              <KeyRound /> Set {health.provider === "openai" ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY"} in
              backend/.env
            </Badge>
          )}
          {health?.api_key_configured && (
            <span className="hidden text-xs text-muted-foreground sm:inline">
              {health.provider} · grader <span className="font-mono">{health.grader_model}</span>
            </span>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
