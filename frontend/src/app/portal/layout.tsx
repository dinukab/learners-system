import { Suspense } from "react";
import { PortalShell } from "@/components/portal-shell";
import { ShellFallback } from "@/components/shell-fallback";

export default function PortalLayout({ children }: LayoutProps<"/portal">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <PortalShell>{children}</PortalShell>
    </Suspense>
  );
}
