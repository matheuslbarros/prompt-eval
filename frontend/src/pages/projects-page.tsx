import { motion } from "framer-motion";
import { FlaskConical, FolderPlus, Plus } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useCreateProject, useProjects } from "@/api/hooks";
import { EmptyState, ErrorMessage, LoadingBlock } from "@/components/feedback";
import { ProjectForm } from "@/components/project-form";
import { ScoreBadge } from "@/components/score";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function ProjectsPage() {
  const { data: projects, isLoading, error } = useProjects();
  const createProject = useCreateProject();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const newProjectDialog = (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus /> New project
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogTitle>New project</DialogTitle>
        <DialogDescription>
          A project groups a task, its test dataset, and every prompt version you try.
        </DialogDescription>
        <ProjectForm
          submitLabel="Create project"
          showExample
          pending={createProject.isPending}
          error={createProject.error}
          onSubmit={(data) =>
            createProject.mutate(data, {
              onSuccess: (project) => {
                setOpen(false);
                navigate(`/projects/${project.id}`);
              },
            })
          }
        />
      </DialogContent>
    </Dialog>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Draft a prompt, build a dataset, grade the outputs, iterate.
          </p>
        </div>
        {newProjectDialog}
      </div>

      <ErrorMessage error={error} />
      {isLoading && <LoadingBlock />}

      {projects?.length === 0 && (
        <EmptyState
          icon={<FolderPlus />}
          title="No projects yet"
          description="Create one to start evaluating prompts. The course's meal-plan example is one click away."
        />
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {projects?.map((project, index) => (
          <motion.div
            key={project.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.04, duration: 0.2 }}
          >
            <Link
              to={`/projects/${project.id}`}
              className="flex h-full flex-col gap-3 rounded-lg border border-border bg-card p-5 transition-colors hover:border-primary/50"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-medium leading-snug">{project.name}</h2>
                <ScoreBadge score={project.best_score} />
              </div>
              <p className="line-clamp-2 text-sm text-muted-foreground">{project.task_description}</p>
              <div className="mt-auto flex gap-4 pt-2 text-xs text-muted-foreground">
                <span>{project.prompt_count} prompts</span>
                <span>{project.test_case_count} cases</span>
                <span className="flex items-center gap-1">
                  <FlaskConical className="size-3" /> {project.run_count} runs
                </span>
              </div>
            </Link>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
