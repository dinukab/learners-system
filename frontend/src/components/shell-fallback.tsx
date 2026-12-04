import { Skeleton } from "@/components/ui/skeleton";

export function ShellFallback() {
  return (
    <div className="flex flex-1 items-center justify-center p-8" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-8 w-48" />
    </div>
  );
}
