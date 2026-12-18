import { type FormEvent, useState } from "react";
import type { OutputFormat, ProjectInput } from "@/api/types";
import { ErrorMessage, Spinner } from "./feedback";
import { KeyValueEditor, type KeyValueRow, toRecord, toRows } from "./list-editor";
import { Button } from "./ui/button";
import { Input, Textarea } from "./ui/input";
import { Field } from "./ui/label";
import { Select } from "./ui/select";

const FORMAT_OPTIONS: { value: OutputFormat; label: string }[] = [
  { value: "none", label: "Free text (model grading only)" },
  { value: "json", label: "JSON (+ syntax check)" },
  { value: "python", label: "Python (+ syntax check)" },
  { value: "regex", label: "Regex (+ syntax check)" },
];

export const EXAMPLE_PROJECT: ProjectInput = {
  name: "Athlete meal plan",
  task_description: "Write a compact, concise 1 day meal plan for a single athlete",
  inputs_spec: {
    height: "Athlete's height in cm",
    weight: "Athlete's weight in kg",
    goal: "Goal of the athlete",
    restrictions: "Dietary restrictions of the athlete",
  },
  extra_criteria:
    "The output should include:\n- Daily caloric total\n- Macronutrient breakdown\n- Meals with exact foods, portions, and timing",
  output_format: "none",
};

interface ProjectFormProps {
  initial?: ProjectInput;
  submitLabel: string;
  pending: boolean;
  error: unknown;
  onSubmit: (data: ProjectInput) => void;
  showExample?: boolean;
}

export function ProjectForm({
  initial,
  submitLabel,
  pending,
  error,
  onSubmit,
  showExample,
}: ProjectFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [task, setTask] = useState(initial?.task_description ?? "");
  const [rows, setRows] = useState<KeyValueRow[]>(toRows(initial?.inputs_spec ?? {}));
  const [extra, setExtra] = useState(initial?.extra_criteria ?? "");
  const [format, setFormat] = useState<OutputFormat>(initial?.output_format ?? "none");

  function fill(data: ProjectInput) {
    setName(data.name);
    setTask(data.task_description);
    setRows(toRows(data.inputs_spec));
    setExtra(data.extra_criteria);
    setFormat(data.output_format);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit({
      name: name.trim(),
      task_description: task.trim(),
      inputs_spec: toRecord(rows),
      extra_criteria: extra,
      output_format: format,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Field label="Name" htmlFor="project-name">
        <Input id="project-name" value={name} onChange={(e) => setName(e.target.value)} required />
      </Field>
      <Field
        label="Task description"
        htmlFor="project-task"
        hint="What the prompt should accomplish. Used to generate test cases and by the grader."
      >
        <Textarea id="project-task" value={task} onChange={(e) => setTask(e.target.value)} required />
      </Field>
      <Field label="Prompt inputs" hint="Each input becomes a {placeholder} in your prompt template.">
        <KeyValueEditor rows={rows} onChange={setRows} />
      </Field>
      <Field
        label="Mandatory criteria (optional)"
        htmlFor="project-extra"
        hint="Any violation caps the model grade at 3."
      >
        <Textarea id="project-extra" value={extra} onChange={(e) => setExtra(e.target.value)} />
      </Field>
      <Field
        label="Expected output format"
        htmlFor="project-format"
        hint="Code formats add a syntax grade: final = (model + syntax) / 2."
      >
        <Select
          id="project-format"
          value={format}
          onValueChange={(value) => setFormat(value as OutputFormat)}
          options={FORMAT_OPTIONS}
        />
      </Field>
      <ErrorMessage error={error} />
      <div className="flex justify-between gap-2">
        {showExample ? (
          <Button type="button" variant="ghost" onClick={() => fill(EXAMPLE_PROJECT)}>
            Use course example
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={pending}>
          {pending && <Spinner />} {submitLabel}
        </Button>
      </div>
    </form>
  );
}
