import { ArrowLeft, Database, FileText, FlaskConical, GitCompare, Settings } from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useProject } from "@/api/hooks";
import { ErrorMessage, LoadingBlock } from "@/components/feedback";
import { ScoreBadge } from "@/components/score";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CompareTab } from "./project/compare-tab";
import { DatasetTab } from "./project/dataset-tab";
import { PromptsTab } from "./project/prompts-tab";
import { RunsTab } from "./project/runs-tab";
import { SettingsTab } from "./project/settings-tab";

const TABS = ["prompts", "dataset", "runs", "compare", "settings"] as const;
type Tab = (typeof TABS)[number];

export function ProjectPage() {
  const projectId = Number(useParams().projectId);
  const { data: project, isLoading, error } = useProject(projectId);
  const [params, setParams] = useSearchParams();
  const requested = params.get("tab") as Tab | null;
  const tab: Tab = requested && TABS.includes(requested) ? requested : "prompts";

  if (isLoading) return <LoadingBlock />;
  if (error || !project) return <ErrorMessage error={error ?? "Project not found"} />;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link to="/" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-3" /> Projects
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">{project.name}</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{project.task_description}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {Object.keys(project.inputs_spec).map((key) => (
                <Badge key={key} className="font-mono">{`{${key}}`}</Badge>
              ))}
              {project.output_format !== "none" && (
                <Badge tone="primary">{project.output_format} output</Badge>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            Best <ScoreBadge score={project.best_score} />
          </div>
        </div>
      </div>

      <Tabs value={tab} onValueChange={(value) => setParams({ tab: value }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="prompts">
            <FileText /> Prompts <span className="text-xs text-muted-foreground">{project.prompt_count}</span>
          </TabsTrigger>
          <TabsTrigger value="dataset">
            <Database /> Dataset{" "}
            <span className="text-xs text-muted-foreground">{project.test_case_count}</span>
          </TabsTrigger>
          <TabsTrigger value="runs">
            <FlaskConical /> Runs <span className="text-xs text-muted-foreground">{project.run_count}</span>
          </TabsTrigger>
          <TabsTrigger value="compare">
            <GitCompare /> Compare
          </TabsTrigger>
          <TabsTrigger value="settings">
            <Settings /> Settings
          </TabsTrigger>
        </TabsList>
        <TabsContent value="prompts">
          <PromptsTab project={project} />
        </TabsContent>
        <TabsContent value="dataset">
          <DatasetTab project={project} />
        </TabsContent>
        <TabsContent value="runs">
          <RunsTab project={project} />
        </TabsContent>
        <TabsContent value="compare">
          <CompareTab project={project} />
        </TabsContent>
        <TabsContent value="settings">
          <SettingsTab project={project} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
