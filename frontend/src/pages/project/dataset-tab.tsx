import { Database, Download, Pencil, Plus, Sparkles, Trash2, Upload } from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";
import {
  useDeleteTestCase,
  useGenerateTestCases,
  useImportTestCases,
  useSaveTestCase,
  useTestCases,
} from "@/api/hooks";
import type { Project, TestCase, TestCaseInput } from "@/api/types";
import { EmptyState, ErrorMessage, LoadingBlock, Spinner } from "@/components/feedback";
import { ListEditor } from "@/components/list-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { downloadJson } from "@/lib/utils";

export function DatasetTab({ project }: { project: Project }) {
  const { data: testCases, isLoading } = useTestCases(project.id);
  const generate = useGenerateTestCases(project.id);
  const importCases = useImportTestCases(project.id);
  const deleteCase = useDeleteTestCase(project.id);
  const [numCases, setNumCases] = useState(5);
  const [editing, setEditing] = useState<TestCase | "new" | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const hasInputs = Object.keys(project.inputs_spec).length > 0;

  async function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setImportError(null);
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!Array.isArray(parsed)) throw new Error("Expected a JSON array of test cases");
      importCases.mutate(parsed as TestCaseInput[]);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : String(error));
    }
  }

  function exportDataset() {
    const data = (testCases ?? []).map(({ scenario, prompt_inputs, solution_criteria }) => ({
      scenario,
      prompt_inputs,
      solution_criteria,
      task_description: project.task_description,
    }));
    downloadJson(`${project.name.replace(/\W+/g, "_").toLowerCase()}_dataset.json`, data);
  }

  if (isLoading || !testCases) return <LoadingBlock />;

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Generate with Claude" htmlFor="num-cases">
            <div className="flex gap-2">
              <Input
                id="num-cases"
                type="number"
                min={1}
                max={50}
                className="w-20"
                value={numCases}
                onChange={(e) => setNumCases(Math.min(50, Math.max(1, Number(e.target.value))))}
              />
              <Button disabled={generate.isPending || !hasInputs} onClick={() => generate.mutate(numCases)}>
                {generate.isPending ? <Spinner /> : <Sparkles />}
                {generate.isPending ? "Generating…" : "Generate cases"}
              </Button>
            </div>
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" disabled={!hasInputs} onClick={() => setEditing("new")}>
            <Plus /> Add case
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => fileRef.current?.click()}
            disabled={importCases.isPending}
          >
            <Upload /> Import JSON
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleImport}
          />
          <Button variant="secondary" size="sm" disabled={testCases.length === 0} onClick={exportDataset}>
            <Download /> Export
          </Button>
        </div>
      </Card>

      <ErrorMessage error={generate.error ?? importCases.error ?? importError} />
      {generate.data && generate.data.errors.length > 0 && (
        <ErrorMessage
          error={`${generate.data.errors.length} case(s) failed to generate: ${generate.data.errors[0]}`}
        />
      )}
      {!hasInputs && <ErrorMessage error="Declare prompt inputs in Settings before building a dataset." />}

      {testCases.length === 0 ? (
        <EmptyState
          icon={<Database />}
          title="Empty dataset"
          description="Generate diverse test cases with Claude (ideas first, then one case per idea), add them by hand, or import a dataset.json from the course notebook."
        />
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">{testCases.length} test cases</p>
          {testCases.map((testCase, index) => (
            <Card key={testCase.id} className="flex flex-col gap-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-2">
                  <Badge className="mt-0.5 shrink-0">#{index + 1}</Badge>
                  <p className="text-sm font-medium">{testCase.scenario || "Untitled scenario"}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button size="icon" variant="ghost" onClick={() => setEditing(testCase)} aria-label="Edit">
                    <Pencil />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Delete"
                    onClick={() => confirm("Delete this test case?") && deleteCase.mutate(testCase.id)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
              <dl className="grid gap-2 sm:grid-cols-2">
                {Object.entries(testCase.prompt_inputs).map(([key, value]) => (
                  <div key={key} className="min-w-0 rounded-md bg-muted/50 px-3 py-2">
                    <dt className="font-mono text-xs text-primary/90">{key}</dt>
                    <dd className="line-clamp-3 text-xs text-muted-foreground">{String(value)}</dd>
                  </div>
                ))}
              </dl>
              {testCase.solution_criteria.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                  {testCase.solution_criteria.map((criterion) => (
                    <li key={criterion}>
                      <Badge tone="neutral" className="font-normal">
                        {criterion}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>
      )}

      {editing && (
        <TestCaseDialog
          project={project}
          testCase={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function TestCaseDialog({
  project,
  testCase,
  onClose,
}: {
  project: Project;
  testCase: TestCase | null;
  onClose: () => void;
}) {
  const save = useSaveTestCase(project.id);
  const keys = Object.keys(project.inputs_spec);
  const [scenario, setScenario] = useState(testCase?.scenario ?? "");
  const [inputs, setInputs] = useState<Record<string, string>>(() =>
    Object.fromEntries(keys.map((key) => [key, String(testCase?.prompt_inputs[key] ?? "")])),
  );
  const [criteria, setCriteria] = useState<string[]>(testCase?.solution_criteria ?? [""]);

  function submit() {
    save.mutate(
      {
        id: testCase?.id,
        data: { scenario, prompt_inputs: inputs, solution_criteria: criteria.filter((c) => c.trim()) },
      },
      { onSuccess: onClose },
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogTitle>{testCase ? "Edit test case" : "New test case"}</DialogTitle>
        <DialogDescription>
          Inputs fill the template placeholders; criteria guide the grader.
        </DialogDescription>
        <Field label="Scenario" htmlFor="tc-scenario">
          <Input id="tc-scenario" value={scenario} onChange={(e) => setScenario(e.target.value)} />
        </Field>
        {keys.map((key) => (
          <Field key={key} label={key} hint={project.inputs_spec[key]} htmlFor={`tc-${key}`}>
            <Textarea
              id={`tc-${key}`}
              className="min-h-12"
              value={inputs[key] ?? ""}
              onChange={(e) => setInputs((current) => ({ ...current, [key]: e.target.value }))}
            />
          </Field>
        ))}
        <Field label="Solution criteria" hint="1–4 concise, measurable items scoped to the task.">
          <ListEditor items={criteria} onChange={setCriteria} addLabel="Add criterion" />
        </Field>
        <ErrorMessage error={save.error} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={save.isPending} onClick={submit}>
            {save.isPending && <Spinner />} Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
