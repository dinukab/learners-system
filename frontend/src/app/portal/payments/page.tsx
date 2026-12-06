"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Receipt as ReceiptIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/page-header";
import { FormError } from "@/components/form-field";
import { api } from "@/lib/api";
import { formatDay } from "@/lib/exams";
import { formatLkr, type Account } from "@/lib/finance";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export default function MyPaymentsPage() {
  const t = useT();
  const account = useQuery({
    queryKey: ["my-account"],
    queryFn: ({ signal }) => api<Account>("/me/account", { signal }),
  });
  if (account.isPending) return <Skeleton className="h-60 w-full" />;
  if (account.isError) return <FormError messages={[account.error.message]} />;
  const a = account.data;
  const due = a.summary.balanceCents;
  return (
    <>
      <PageHeader title={t("pay.title")} description={t("pay.desc")} />
      <div
        className={cn(
          "mb-6 rounded-xl border p-4",
          due > 0 ? "border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40" : "border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40",
        )}
      >
        <p className="text-sm text-muted-foreground">{t(due > 0 ? "pay.toPay" : due < 0 ? "pay.credit" : "pay.balance")}</p>
        <p className="text-3xl font-semibold tabular-nums">{formatLkr(Math.abs(due))}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("pay.summary", {
            fees: formatLkr(a.summary.chargedCents),
            paid: formatLkr(a.summary.paidCents - a.summary.refundedCents - a.summary.voidedCents),
          })}
        </p>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("pay.fees")}</CardTitle>
          </CardHeader>
          <CardContent>
            {a.charges.filter((c) => !c.voided).length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("pay.noFees")}</p>
            ) : (
              <ul className="divide-y text-sm">
                {a.charges
                  .filter((c) => !c.voided)
                  .map((c) => (
                    <li key={c.id} className="flex items-start justify-between gap-3 py-2">
                      <span>
                        {c.description}
                        <span className="block text-xs text-muted-foreground">
                          {formatDay(c.chargedOn)}
                          {c.dueOn ? ` · ${t("pay.due", { date: formatDay(c.dueOn) })}` : ""}
                        </span>
                      </span>
                      <span className="shrink-0 tabular-nums">{formatLkr(c.amountCents)}</span>
                    </li>
                  ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("pay.payments")}</CardTitle>
          </CardHeader>
          <CardContent>
            {a.payments.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("pay.noPayments")}</p>
            ) : (
              <ul className="divide-y text-sm">
                {a.payments.map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-3 py-2">
                    <span>
                      <Link href={`/portal/payments/${p.id}`} className="inline-flex min-h-8 items-center gap-1 font-mono font-medium text-primary underline-offset-4 hover:underline">
                        <ReceiptIcon className="size-3.5" aria-hidden />
                        {p.receiptNo}
                      </Link>
                      {p.voided ? <span className="ml-2 rounded bg-muted px-1.5 text-xs">{t("pay.void")}</span> : null}
                      <span className="block text-xs text-muted-foreground">
                        {formatDay(p.paidOn)} · {t(`method.${p.method}`)}
                        {p.refundedCents ? ` · ${t("pay.refunded", { amount: formatLkr(p.refundedCents) })}` : ""}
                      </span>
                    </span>
                    <span className={cn("shrink-0 tabular-nums", p.voided && "text-muted-foreground line-through")}>{formatLkr(p.amountCents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
