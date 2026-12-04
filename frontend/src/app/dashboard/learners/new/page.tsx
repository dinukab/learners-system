"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { PermissionGate } from "@/components/permission-gate";
import { LearnerForm } from "../learner-form";

export default function RegisterLearnerPage() {
  const router = useRouter();
  return (
    <PermissionGate permission="learner.create">
      <div className="mx-auto max-w-3xl">
        <PageHeader
          title="Register a learner"
          description={
            <>
              <span className="font-si">ලියාපදිංචි කිරීමේ පෝරමය</span> · Fields marked * are required.
            </>
          }
        />
        <LearnerForm
          cancelHref="/dashboard/learners"
          onSaved={(learner) => {
            toast.success(`Registered ${learner.nameWithInitials} as ${learner.registrationNo}`);
            router.push(`/dashboard/learners/${learner.id}`);
          }}
        />
      </div>
    </PermissionGate>
  );
}
