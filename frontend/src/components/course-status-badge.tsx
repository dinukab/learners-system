import { cn } from "@/lib/utils";
import { COURSE_STATUS_LABELS, COURSE_STATUS_STYLES, type CourseStatus } from "@/lib/learning";

export function CourseStatusBadge({ status }: { status: CourseStatus }) {
  return (
    <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", COURSE_STATUS_STYLES[status])}>
      {COURSE_STATUS_LABELS[status]}
    </span>
  );
}
