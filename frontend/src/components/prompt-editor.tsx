import { useMutation } from "@tanstack/react-query";
import { ChevronDown, Play, Save, Sparkles, Wand2 } from "lucide-react";
import { useRef, useState } from "react";
import { api } from "@/api/client";
import { useCreatePrompt, useHealth, useStartRun } from "@/api/hooks";
import type { Project, PromptDraft, PromptVersion, Run, TestCase } from "@/api/types";
import { cn, extractPlaceholders } from "@/lib/utils";
import { ErrorMessage, Spinner } from "./feedback";
import { LintPanel } from "./lint-panel";
import { ListEditor } from "./list-editor";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Input, Textarea } from "./ui/input";
import { Field } from "./ui/label";

export const EMPTY_DRAFT: PromptDraft = {
  label: "",
  notes: "",
  system_prompt: "",
  template: "",
  prefill: "",
  stop_sequences: [],
  model: "",
  temperature: 1,
  max_tokens: 1000,
};

export function toDraft(prompt: PromptVersion | null | undefined): PromptDraft {
  if (!prompt) return EMPTY_DRAFT;
  const { notes, system_prompt, template, prefill, stop_sequences, model, temperature, max_tokens } = prompt;
  // label starts empty: a new version deserves its own description
  return {
    label: "",
    notes,
    system_prompt,
    template,
    prefill,
    stop_sequences,
    model,
    temperature,
    max_tokens,
  };
}

function starterTemplate(project: Project): string {
  const keys = Object.keys(project.inputs_spec);
  const inputs = keys.map((key) => `<${key}>\n{${key}}\n</${key}>`).join("\n\n");
  return `Please solve the following task: ${project.task_description}\n\n${inputs}`;
}

interface PromptEditorProps {
  project: Project;
  base: PromptVersion | null;
  nextVersion: number;
  testCases: TestCase[];
  onSaved: (prompt: PromptVersion, run?: Run) => void;
}

export function PromptEditor({ project, base, nextVersion, testCases, onSaved }: PromptEditorProps) {
  const [draft, setDraft] = useState<PromptDraft>(() =>
    base ? toDraft(base) : { ...EMPTY_DRAFT, template: starterTemplate(project) },
  );
  const [showAdvanced, setShowAdvanced] = useState(
    Boolean(base?.prefill || base?.stop_sequences.length || base?.model),
  );
  const templateRef = useRef<HTMLTextAreaElement>(null);

  const { data: health } = useHealth();
  const isAnthropic = health?.provider !== "openai";
  const createPrompt = useCreatePrompt(project.id);
  const startRun = useStartRun(project.id);
  const review = useMutation({
    mutationFn: () => api.projects.review(project.id, draft.template, draft.system_prompt),
  });

  const set = <K extends keyof PromptDraft>(key: K, value: PromptDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const declared = Object.keys(project.inputs_spec);
  const used = extractPlaceholders(draft.template);

  function insertPlaceholder(name: string) {
    const area = templateRef.current;
    const token = `{${name}}`;
    if (!area) return set("template", draft.template + token);
    const { selectionStart, selectionEnd } = area;
    set("template", draft.template.slice(0, selectionStart) + token + draft.template.slice(selectionEnd));
    requestAnimationFrame(() => {
      area.focus();
      area.setSelectionRange(selectionStart + token.length, selectionStart + token.length);
    });
  }

  async function save(run: boolean) {
    const cleaned = { ...draft, stop_sequences: draft.stop_sequences.filter((s) => s.length > 0) };
    const prompt = await createPrompt.mutateAsync(cleaned);
    const started = run ? await startRun.mutateAsync(prompt.id) : undefined;
    onSaved(prompt, started);
  }

  const saving = createPrompt.isPending || startRun.isPending;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {base ? (
            <span>
              Editing from <Badge>v{base.version}</Badge> — saving creates{" "}
              <Badge tone="primary">v{nextVersion}</Badge>
            </span>
          ) : (
            <span>
              New prompt — saving creates <Badge tone="primary">v{nextVersion}</Badge>
            </span>
          )}
        </div>

        <Field
          label="Version label"
          htmlFor="prompt-label"
          hint='What changed, e.g. "added guidelines" or "XML tags"'
        >
          <Input id="prompt-label" value={draft.label} onChange={(e) => set("label", e.target.value)} />
        </Field>

        <Field label="System prompt (optional)" htmlFor="prompt-system">
          <Textarea
            id="prompt-system"
            className="min-h-16 font-mono text-xs"
            value={draft.system_prompt}
            onChange={(e) => set("system_prompt", e.target.value)}
          />
        </Field>

        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="prompt-template" className="text-xs font-medium text-muted-foreground">
              User message template
            </label>
            <div className="flex flex-wrap gap-1">
              {declared.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => insertPlaceholder(name)}
                  className={cn(
                    "rounded px-1.5 py-0.5 font-mono text-xs transition-colors cursor-pointer",
                    used.includes(name)
                      ? "bg-primary/15 text-primary"
                      : "bg-destructive/15 text-destructive hover:bg-destructive/25",
                  )}
                  title={used.includes(name) ? project.inputs_spec[name] : "Not used yet — click to insert"}
                >
                  {`{${name}}`}
                </button>
              ))}
            </div>
          </div>
          <Textarea
            id="prompt-template"
            ref={templateRef}
            className="min-h-80 font-mono text-xs"
            value={draft.template}
            onChange={(e) => set("template", e.target.value)}
            spellCheck={false}
          />
        </div>

        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="flex items-center gap-1 self-start text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
        >
          <ChevronDown className={cn("size-3.5 transition-transform", showAdvanced && "rotate-180")} />
          Model, prefill & stop sequences
        </button>
        {showAdvanced && (
          <Card className="grid gap-4 p-4 sm:grid-cols-2">
            <Field
              label="Model"
              htmlFor="prompt-model"
              hint={`Blank = server default${health ? ` (${health.provider})` : ""}`}
            >
              <Input
                id="prompt-model"
                className="font-mono text-xs"
                placeholder={health?.default_model ?? "claude-haiku-4-5"}
                value={draft.model}
                onChange={(e) => set("model", e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Temperature"
                htmlFor="prompt-temp"
                hint={isAnthropic ? "Not used by Anthropic models" : "Dropped if the model rejects it"}
              >
                <Input
                  id="prompt-temp"
                  type="number"
                  min={0}
                  max={1}
                  step={0.1}
                  value={draft.temperature}
                  onChange={(e) => set("temperature", Number(e.target.value))}
                />
              </Field>
              <Field label="Max tokens" htmlFor="prompt-max">
                <Input
                  id="prompt-max"
                  type="number"
                  min={1}
                  value={draft.max_tokens}
                  onChange={(e) => set("max_tokens", Number(e.target.value))}
                />
              </Field>
            </div>
            <Field
              label="Assistant prefill"
              htmlFor="prompt-prefill"
              hint={
                isAnthropic
                  ? "e.g. ```json, not every model supports prefill"
                  : "Emulated with an instruction on OpenAI"
              }
            >
              <Input
                id="prompt-prefill"
                className="font-mono text-xs"
                value={draft.prefill}
                onChange={(e) => set("prefill", e.target.value)}
              />
            </Field>
            <Field label="Stop sequences" hint="e.g. ``` to cut the closing fence">
              <ListEditor
                items={draft.stop_sequences}
                onChange={(items) => set("stop_sequences", items)}
                addLabel="Add stop sequence"
                max={4}
              />
            </Field>
          </Card>
        )}

        <Field label="Notes" htmlFor="prompt-notes">
          <Textarea
            id="prompt-notes"
            className="min-h-14"
            value={draft.notes}
            onChange={(e) => set("notes", e.target.value)}
          />
        </Field>

        <ErrorMessage error={createPrompt.error ?? startRun.error} />

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={saving || !draft.template.trim()} onClick={() => save(false)}>
            <Save /> Save v{nextVersion}
          </Button>
          <Button
            disabled={saving || !draft.template.trim() || testCases.length === 0}
            onClick={() => save(true)}
            title={testCases.length === 0 ? "Add test cases first" : undefined}
          >
            {saving ? <Spinner /> : <Play />} Save & run eval
          </Button>
        </div>

        <Playground
          projectId={project.id}
          draft={draft}
          testCases={testCases}
          inputsSpec={project.inputs_spec}
        />
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:self-start">
        <Card className="p-4">
          <LintPanel projectId={project.id} template={draft.template} prefill={draft.prefill} />
        </Card>
        <Card className="flex flex-col gap-3 p-4">
          <div>
            <p className="text-sm font-semibold">AI review</p>
            <p className="text-xs text-muted-foreground">
              Ask Claude to critique the prompt against the techniques.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            disabled={review.isPending || !draft.template.trim()}
            onClick={() => review.mutate()}
          >
            {review.isPending ? <Spinner /> : <Sparkles />} Review prompt
          </Button>
          <ErrorMessage error={review.error} />
          {review.data && (
            <div className="flex flex-col gap-3 text-sm">
              <p className="text-muted-foreground">{review.data.summary}</p>
              <ul className="flex flex-col gap-2">
                {review.data.suggestions.map((s, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: static list from one response
                  <li key={i} className="rounded-md bg-muted/60 p-2 text-xs">
                    {s.technique && <p className="font-medium">{s.technique}</p>}
                    {s.issue && <p className="text-muted-foreground">{s.issue}</p>}
                    {s.fix && <p className="mt-1 text-primary/90">{s.fix}</p>}
                  </li>
                ))}
              </ul>
              {review.data.improved_template && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    set("template", review.data.improved_template);
                    if (!draft.label) set("label", "AI-reviewed rewrite");
                  }}
                >
                  <Wand2 /> Apply rewritten template
                </Button>
              )}
            </div>
          )}
        </Card>
      </aside>
    </div>
  );
}

function Playground({
  projectId,
  draft,
  testCases,
  inputsSpec,
}: {
  projectId: number;
  draft: PromptDraft;
  testCases: TestCase[];
  inputsSpec: Record<string, string>;
}) {
  const [inputs, setInputs] = useState<Record<string, string>>(() => testCases[0]?.prompt_inputs ?? {});
  const [showRendered, setShowRendered] = useState(false);
  const run = useMutation({ mutationFn: () => api.prompts.playground(projectId, draft, inputs) });

  return (
    <Card className="flex flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">Playground</p>
          <p className="text-xs text-muted-foreground">
            Try the unsaved draft once. Useful, but no substitute for an eval.
          </p>
        </div>
        {testCases.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {testCases.slice(0, 6).map((tc, i) => (
              <Button
                key={tc.id}
                size="sm"
                variant="ghost"
                onClick={() => setInputs(tc.prompt_inputs)}
                title={tc.scenario}
              >
                Case {i + 1}
              </Button>
            ))}
          </div>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.keys(inputsSpec).map((key) => (
          <Field key={key} label={key} htmlFor={`pg-${key}`}>
            <Textarea
              id={`pg-${key}`}
              className="min-h-10 text-xs"
              value={inputs[key] ?? ""}
              onChange={(e) => setInputs((current) => ({ ...current, [key]: e.target.value }))}
            />
          </Field>
        ))}
      </div>
      <Button
        size="sm"
        variant="secondary"
        className="self-start"
        disabled={run.isPending || !draft.template.trim()}
        onClick={() => run.mutate()}
      >
        {run.isPending ? <Spinner /> : <Play />} Run once
      </Button>
      <ErrorMessage error={run.error} />
      {run.data && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            className="self-start text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            onClick={() => setShowRendered((v) => !v)}
          >
            {showRendered ? "Hide" : "Show"} rendered prompt
          </button>
          {showRendered && (
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-md bg-muted/50 p-3 font-mono text-xs text-muted-foreground">
              {run.data.rendered_prompt}
            </pre>
          )}
          <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-background/50 p-3 font-mono text-xs">
            {run.data.output}
          </pre>
        </div>
      )}
    </Card>
  );
}
