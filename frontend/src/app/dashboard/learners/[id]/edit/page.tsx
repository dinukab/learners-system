"use client";

import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/page-header";
import { PermissionGate } from "@/components/permission-gate";
import { FormError } from "@/components/form-field";
import { ApiError } from "@/lib/api";
import { LearnerForm } from "../../learner-form";
import { useLearner } from "../../use-learner";

export default function EditLearnerPage() {
  return (
    <PermissionGate permission="learner.update">
      <EditLearner />
    </PermissionGate>
  );
}

function EditLearner() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const learner = useLearner(id);
  const back = `/dashboard/learners/${id}`;

  if (learner.isError) {
    return <FormError messages={learner.error instanceof ApiError ? learner.error.messages : ["Could not load the learner."]} />;
  }
  if (!learner.data) return <Skeleton className="mx-auto h-96 max-w-3xl" />;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={`Edit ${learner.data.nameWithInitials}`} description={`Registration No ${learner.data.registrationNo}`} />
      <LearnerForm
        key={learner.data.updatedAt}
        learner={learner.data}
        cancelHref={back}
        onSaved={() => {
          toast.success("Learner details saved");
          router.push(back);
        }}
      />
    </div>
  );
}
