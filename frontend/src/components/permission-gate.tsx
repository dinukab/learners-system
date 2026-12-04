"use client";

import type { ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import { useCan, useMe } from "@/hooks/use-me";

/**
 * Renders the page only for users with `permission`. The API enforces the
 * same rule; this just shows a clear message instead of failed requests.
 */
export function PermissionGate({ permission, children }: { permission: string; children: ReactNode }) {
  const { data } = useMe();
  const can = useCan();
  if (!data) return null;
  if (!can(permission)) {
    return (
      <div className="mx-auto mt-16 max-w-md text-center">
        <ShieldAlert className="mx-auto mb-3 size-10 text-muted-foreground" aria-hidden />
        <h1 className="text-lg font-semibold">You don’t have access to this page</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Ask a School Admin if you need it for your work.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}
