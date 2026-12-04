"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/page-header";
import { PermissionGate } from "@/components/permission-gate";
import { FormError, FormField } from "@/components/form-field";
import { useMe } from "@/hooks/use-me";
import { api, qs } from "@/lib/api";
import { formatDay } from "@/lib/exams";
import { METHOD_LABELS, formatLkr, type Balances, type PaymentList } from "@/lib/finance";
import { todayIn } from "@/lib/scheduling";
import { cn } from "@/lib/utils";

export default function PaymentsPage() {
  return (
    <PermissionGate permission="payment.read">
      <Finance />
    </PermissionGate>
  );
}

function Finance() {
  const [tab, setTab] = useState<"received" | "balances">("received");
  return (
    <>
      <PageHeader title="Payments" description="Money received and balances learners still owe. Record payments from a learner’s page." />
      <div role="tablist" aria-label="Payments views" className="mb-4 inline-flex rounded-lg border p-0.5">
        {(
          [
            ["received", "Money received"],
            ["balances", "Balances due"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn("rounded-md px-3 py-1.5 text-sm", tab === key ? "bg-primary text-primary-foreground" : "hover:bg-accent")}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "received" ? <Received /> : <BalancesDue />}
    </>
  );
}

function Received() {
  const { data: me } = useMe();
  const today = todayIn(me?.school.timezone ?? "Asia/Colombo");
  const monthStart = `${today.slice(0, 8)}01`;
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const valid = !!from && !!to && from <= to;
  const list = useQuery({
    queryKey: ["payments", from, to],
    queryFn: ({ signal }) => api<PaymentList>(`/payments${qs({ from, to })}`, { signal }),
    enabled: valid,
  });
  const t = list.data?.totals;
  const rows = list.data?.payments ?? [];
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <FormField label="From" name="from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="w-40" />
        <FormField label="To" name="to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="w-40" />
        <Button variant="outline" onClick={() => { setFrom(today); setTo(today); }}>
          Today
        </Button>
        <Button variant="outline" onClick={() => { setFrom(monthStart); setTo(today); }}>
          This month
        </Button>
      </div>
      {list.isError ? <FormError messages={[list.error.message]} /> : null}
      {list.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : t ? (
        <>
          <dl className="mb-4 grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
            <Tile label="Cash" value={formatLkr(t.byMethod.CASH)} />
            <Tile label="Bank transfer / deposit" value={formatLkr(t.byMethod.BANK_TRANSFER)} />
            <Tile label="Refunded / voided" value={formatLkr(t.refundedCents + t.voidedCents)} />
            <Tile label={`Net received (${t.count} receipts)`} value={formatLkr(t.netCents)} strong />
          </dl>
          {rows.length === 0 ? (
            <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No payments in these dates.</p>
          ) : (
            <div className="rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Receipt</TableHead>
                    <TableHead>Learner</TableHead>
                    <TableHead className="hidden md:table-cell">Method</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((p) => (
                    <TableRow key={p.id} className={cn(p.voided && "text-muted-foreground")}>
                      <TableCell>
                        <Link href={`/dashboard/payments/${p.id}`} className="font-mono font-medium underline-offset-4 hover:underline">
                          {p.receiptNo}
                        </Link>
                        {p.voided ? <span className="ml-2 rounded bg-muted px-1.5 text-xs">VOID</span> : null}
                        <span className="block text-xs text-muted-foreground">{formatDay(p.paidOn)}</span>
                      </TableCell>
                      <TableCell>
                        <Link href={`/dashboard/learners/${p.learner.id}`} className="underline-offset-4 hover:underline">
                          {p.learner.nameWithInitials}
                        </Link>
                        <span className="block font-mono text-xs text-muted-foreground">{p.learner.registrationNo}</span>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        {METHOD_LABELS[p.method]}
                        {p.reference ? <span className="block text-xs text-muted-foreground">{p.reference}</span> : null}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <span className={cn(p.voided && "line-through")}>{formatLkr(p.amountCents)}</span>
                        {p.refundedCents ? <span className="block text-xs text-muted-foreground">−{formatLkr(p.refundedCents)} refunded</span> : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </>
      ) : null}
    </>
  );
}

function BalancesDue() {
  const balances = useQuery({
    queryKey: ["balances"],
    queryFn: ({ signal }) => api<Balances>("/finance/balances", { signal }),
  });
  if (balances.isPending) return <Skeleton className="h-40 w-full" />;
  if (balances.isError) return <FormError messages={[balances.error.message]} />;
  const b = balances.data;
  return (
    <>
      <dl className="mb-4 grid grid-cols-2 gap-2 text-sm md:max-w-md">
        <Tile label="Total owed" value={formatLkr(b.totalOwedCents)} strong />
        <Tile label="Learners owing" value={String(b.owingCount)} />
      </dl>
      {b.learners.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nobody owes anything.</p>
      ) : (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Learner</TableHead>
                <TableHead className="hidden md:table-cell">Fees</TableHead>
                <TableHead className="hidden md:table-cell">Paid</TableHead>
                <TableHead className="text-right">Balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {b.learners.map((l) => (
                <TableRow key={l.learnerId}>
                  <TableCell>
                    <Link href={`/dashboard/learners/${l.learnerId}`} className="font-medium underline-offset-4 hover:underline">
                      {l.nameWithInitials}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      <span className="font-mono">{l.registrationNo}</span>
                      {l.phone ? ` · ${l.phone}` : ""}
                      {l.lastPaidOn ? ` · last paid ${formatDay(l.lastPaidOn)}` : " · nothing paid yet"}
                    </span>
                  </TableCell>
                  <TableCell className="hidden tabular-nums md:table-cell">{formatLkr(l.chargedCents)}</TableCell>
                  <TableCell className="hidden tabular-nums md:table-cell">{formatLkr(l.paidCents)}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {l.balanceCents < 0 ? <span className="text-emerald-700 dark:text-emerald-400">{formatLkr(-l.balanceCents)} credit</span> : formatLkr(l.balanceCents)}
                    {l.nextDueOn ? <span className="block text-xs font-normal text-muted-foreground">due {formatDay(l.nextDueOn)}</span> : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

function Tile({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("rounded-lg border p-3", strong && "border-primary/40 bg-primary/5")}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-base font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
