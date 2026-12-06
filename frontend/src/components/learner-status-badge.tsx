"use client";

import { Badge } from "@/components/ui/badge";
import { LEARNER_STATUS_STYLES, type LearnerStatus } from "@/lib/learners";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

export function LearnerStatusBadge({ status }: { status: LearnerStatus }) {
  const t = useT();
  return (
    <Badge variant="secondary" className={cn("font-medium", LEARNER_STATUS_STYLES[status])}>
      {t(`learnerStatus.${status}`)}
    </Badge>
  );
}
