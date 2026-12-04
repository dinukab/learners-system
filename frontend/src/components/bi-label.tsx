import { LABELS, type LabelKey } from "@/lib/learners";
import { cn } from "@/lib/utils";

/** "සම්පූර්ණ නම / Full Name", as on the paper form. */
export function BiLabel({
  field,
  required,
  className,
}: {
  field: LabelKey;
  required?: boolean;
  className?: string;
}) {
  const [si, en] = LABELS[field];
  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-x-1.5", className)}>
      <span className="font-si">{si}</span>
      <span className="text-muted-foreground">/ {en}</span>
      {required ? (
        <span className="text-destructive" aria-hidden>
          *
        </span>
      ) : null}
    </span>
  );
}
