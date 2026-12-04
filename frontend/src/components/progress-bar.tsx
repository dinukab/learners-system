import { cn } from "@/lib/utils";

export function ProgressBar({ percent, className, label }: { percent: number; className?: string; label?: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn("h-2 w-full max-w-48 overflow-hidden rounded-full bg-muted", className)}
    >
      <div
        className={cn("h-full rounded-full transition-[width]", percent >= 100 ? "bg-emerald-600" : "bg-primary")}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}
