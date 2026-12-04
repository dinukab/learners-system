import { Badge } from "@/components/ui/badge";
import { LEARNER_STATUS_LABELS, LEARNER_STATUS_STYLES, type LearnerStatus } from "@/lib/learners";
import { cn } from "@/lib/utils";

export function LearnerStatusBadge({ status }: { status: LearnerStatus }) {
  return (
    <Badge variant="secondary" className={cn("font-medium", LEARNER_STATUS_STYLES[status])}>
      {LEARNER_STATUS_LABELS[status]}
    </Badge>
  );
}
