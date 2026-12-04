"use client";

import { useParams } from "next/navigation";
import { PermissionGate } from "@/components/permission-gate";
import { LearnerDetail } from "./learner-detail";

export default function LearnerPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <PermissionGate permission="learner.read">
      <LearnerDetail id={id} />
    </PermissionGate>
  );
}
