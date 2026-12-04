"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { PermissionGate } from "@/components/permission-gate";
import { FormError } from "@/components/form-field";
import { ReceiptView } from "@/components/receipt-view";
import { api } from "@/lib/api";
import type { Receipt } from "@/lib/finance";

export default function ReceiptPage() {
  return (
    <PermissionGate permission="payment.read">
      <StaffReceipt />
    </PermissionGate>
  );
}

function StaffReceipt() {
  const { id } = useParams<{ id: string }>();
  const receipt = useQuery({
    queryKey: ["receipt", id],
    queryFn: ({ signal }) => api<Receipt>(`/payments/${id}`, { signal }),
  });
  if (receipt.isPending) return <Skeleton className="mx-auto h-96 max-w-[148mm]" />;
  if (receipt.isError) return <FormError messages={[receipt.error.message]} />;
  return (
    <ReceiptView
      receipt={receipt.data}
      backHref={`/dashboard/learners/${receipt.data.learner.id}`}
      backLabel={receipt.data.learner.nameWithInitials}
    />
  );
}
