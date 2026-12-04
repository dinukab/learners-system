import { Badge } from "@/components/ui/badge";
import type { UserStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const STYLES: Record<UserStatus, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  INVITED: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  SUSPENDED: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  DEACTIVATED: "bg-muted text-muted-foreground",
};

const LABELS: Record<UserStatus, string> = {
  ACTIVE: "Active",
  INVITED: "Invited",
  SUSPENDED: "Suspended",
  DEACTIVATED: "Deactivated",
};

export function StatusBadge({ status }: { status: UserStatus }) {
  return (
    <Badge variant="secondary" className={cn("font-medium", STYLES[status])}>
      {LABELS[status]}
    </Badge>
  );
}
