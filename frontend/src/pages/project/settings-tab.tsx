import { Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useDeleteProject, useUpdateProject } from "@/api/hooks";
import type { Project } from "@/api/types";
import { ProjectForm } from "@/components/project-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function SettingsTab({ project }: { project: Project }) {
  const updateProject = useUpdateProject(project.id);
  const deleteProject = useDeleteProject();
  const navigate = useNavigate();

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Project settings</CardTitle>
          <CardDescription>
            Changing inputs or criteria affects future runs only; past results keep a snapshot.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProjectForm
            key={project.id}
            initial={project}
            submitLabel={updateProject.isSuccess && !updateProject.isPending ? "Saved" : "Save changes"}
            pending={updateProject.isPending}
            error={updateProject.error}
            onSubmit={(data) => updateProject.mutate(data)}
          />
        </CardContent>
      </Card>
      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle>Delete project</CardTitle>
          <CardDescription>
            Removes every prompt version, test case and run. This can't be undone.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            variant="destructive"
            disabled={deleteProject.isPending}
            onClick={() => {
              if (confirm(`Delete "${project.name}"?`)) {
                deleteProject.mutate(project.id, { onSuccess: () => navigate("/") });
              }
            }}
          >
            <Trash2 /> Delete project
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
