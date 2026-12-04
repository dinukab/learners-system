import { Suspense } from "react";
import { StaffShell } from "@/components/staff-shell";
import { ShellFallback } from "@/components/shell-fallback";

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <StaffShell>{children}</StaffShell>
    </Suspense>
  );
}
