import { Badge } from "@/components/ui/badge";
import { VEHICLE_STATUS_LABELS, type Vehicle } from "@/lib/scheduling";

export function VehicleStatusBadge({ status }: { status: Vehicle["status"] }) {
  const style =
    status === "AVAILABLE"
      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
      : status === "MAINTENANCE"
        ? "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
        : "bg-muted text-muted-foreground";
  return (
    <Badge variant="secondary" className={style}>
      {VEHICLE_STATUS_LABELS[status]}
    </Badge>
  );
}
