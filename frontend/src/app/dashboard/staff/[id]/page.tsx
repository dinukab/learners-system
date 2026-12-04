import type { Metadata } from "next";
import { Suspense } from "react";
import { PermissionGate } from "@/components/permission-gate";
import { StaffDetail } from "./staff-detail";

export const metadata: Metadata = { title: "Staff member" };

export default function StaffDetailPage() {
  return (
    <Suspense>
      <PermissionGate permission="user.read">
        <StaffDetail />
      </PermissionGate>
    </Suspense>
  );
}
