import { CheckCircle2, Clock, XCircle } from "lucide-react";
import type { RunStatus } from "@/api/types";
import { Spinner } from "./feedback";
import { Badge } from "./ui/badge";

export function RunStatusBadge({ status, progress }: { status: RunStatus; progress?: string }) {
  switch (status) {
    case "completed":
      return (
        <Badge tone="success">
          <CheckCircle2 /> Completed
        </Badge>
      );
    case "failed":
      return (
        <Badge tone="danger">
          <XCircle /> Failed
        </Badge>
      );
    case "running":
      return (
        <Badge tone="primary">
          <Spinner className="size-3" /> Running {progress}
        </Badge>
      );
    default:
      return (
        <Badge>
          <Clock /> Pending
        </Badge>
      );
  }
}
