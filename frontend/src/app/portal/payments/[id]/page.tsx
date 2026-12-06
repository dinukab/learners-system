"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { FormError } from "@/components/form-field";
import { ReceiptView } from "@/components/receipt-view";
import { api } from "@/lib/api";
import type { Receipt } from "@/lib/finance";
import { useT } from "@/lib/i18n";

export default function MyReceiptPage() {
  const { id } = useParams<{ id: string }>();
  const t = useT();
  const receipt = useQuery({
    queryKey: ["my-receipt", id],
    queryFn: ({ signal }) => api<Receipt>(`/me/payments/${id}`, { signal }),
  });
  if (receipt.isPending) return <Skeleton className="mx-auto h-96 max-w-[148mm]" />;
  if (receipt.isError) return <FormError messages={[receipt.error.message]} />;
  return <ReceiptView receipt={receipt.data} backHref="/portal/payments" backLabel={t("pay.title")} />;
}
