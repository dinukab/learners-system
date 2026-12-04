"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Receipt, Undo2, Wallet, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { FormError, FormField } from "@/components/form-field";
import { useCan, useMe } from "@/hooks/use-me";
import { api, ApiError } from "@/lib/api";
import { formatDay } from "@/lib/exams";
import {
  METHOD_LABELS,
  formatLkr,
  newIdempotencyKey,
  parseRupees,
  type Account,
  type Charge,
  type Payment,
  type PaymentMethod,
} from "@/lib/finance";
import { todayIn } from "@/lib/scheduling";
import { cn } from "@/lib/utils";

type DialogState =
  | { kind: "charge" }
  | { kind: "payment" }
  | { kind: "refund"; payment: Payment }
  | { kind: "void-payment"; payment: Payment }
  | { kind: "void-charge"; charge: Charge }
  | null;

/** Charges, payments and balance for one learner (staff view). */
export function LearnerAccount({ learnerId }: { learnerId: string }) {
  const can = useCan();
  const allowed = can("payment.read");
  const [dialog, setDialog] = useState<DialogState>(null);
  const account = useQuery({
    queryKey: ["account", learnerId],
    queryFn: ({ signal }) => api<Account>(`/learners/${learnerId}/account`, { signal }),
    enabled: allowed,
  });
  if (!allowed) return null;
  const a = account.data;
  const canCreate = can("payment.create");
  const canAdjust = can("payment.refund");

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle className="text-base">Payments</CardTitle>
          <CardDescription>Fees charged, money received and the balance.</CardDescription>
        </div>
        {canCreate ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setDialog({ kind: "charge" })}>
              <Plus /> Add fee
            </Button>
            <Button size="sm" onClick={() => setDialog({ kind: "payment" })}>
              <Wallet /> Record payment
            </Button>
          </div>
        ) : null}
      </CardHeader>
      <CardContent className="grid gap-5">
        {account.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : account.isError || !a ? (
          <FormError messages={[account.error?.message ?? "Could not load payments."]} />
        ) : (
          <>
            <dl className="grid grid-cols-3 gap-2 text-sm">
              <Tile label="Fees" value={formatLkr(a.summary.chargedCents)} />
              <Tile label="Paid" value={formatLkr(a.summary.paidCents - a.summary.refundedCents - a.summary.voidedCents)} />
              <Tile
                label={a.summary.balanceCents < 0 ? "In credit" : "Balance due"}
                value={formatLkr(Math.abs(a.summary.balanceCents))}
                tone={a.summary.balanceCents > 0 ? "due" : "ok"}
              />
            </dl>

            <section>
              <h3 className="mb-2 text-sm font-medium">Fees</h3>
              {a.charges.length === 0 ? (
                <p className="text-sm text-muted-foreground">No fees added yet.</p>
              ) : (
                <ul className="divide-y rounded-lg border text-sm">
                  {a.charges.map((c) => (
                    <li key={c.id} className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2", c.voided && "text-muted-foreground")}>
                      <span className="min-w-0 flex-1">
                        <span className={cn("font-medium", c.voided && "line-through")}>{c.description}</span>
                        <span className="block text-xs text-muted-foreground">
                          {formatDay(c.chargedOn)}
                          {c.dueOn ? ` · due ${formatDay(c.dueOn)}` : ""}
                          {c.voided ? ` · cancelled: ${c.voidReason}` : ""}
                          {c.notes ? ` · ${c.notes}` : ""}
                        </span>
                      </span>
                      <span className={cn("tabular-nums", c.voided && "line-through")}>{formatLkr(c.amountCents)}</span>
                      {canAdjust && !c.voided ? (
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={`Cancel fee ${c.description}`}
                          title="Cancel this fee"
                          onClick={() => setDialog({ kind: "void-charge", charge: c })}
                        >
                          <XCircle />
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <h3 className="mb-2 text-sm font-medium">Payments received</h3>
              {a.payments.length === 0 ? (
                <p className="text-sm text-muted-foreground">No payments yet.</p>
              ) : (
                <ul className="divide-y rounded-lg border text-sm">
                  {a.payments.map((p) => (
                    <PaymentRow
                      key={p.id}
                      payment={p}
                      canAdjust={canAdjust}
                      onRefund={() => setDialog({ kind: "refund", payment: p })}
                      onVoid={() => setDialog({ kind: "void-payment", payment: p })}
                    />
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </CardContent>

      {dialog?.kind === "charge" ? <ChargeDialog learnerId={learnerId} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === "payment" && a ? (
        <PaymentDialog learnerId={learnerId} balanceCents={a.summary.balanceCents} onClose={() => setDialog(null)} />
      ) : null}
      {dialog?.kind === "refund" ? <RefundDialog learnerId={learnerId} payment={dialog.payment} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === "void-payment" ? (
        <ReasonDialog
          learnerId={learnerId}
          title={`Void receipt ${dialog.payment.receiptNo}?`}
          description="Use this only for a payment entered by mistake. The receipt stays in the records, marked void, and the amount comes off what the learner has paid."
          confirmLabel="Void payment"
          path={`/payments/${dialog.payment.id}/void`}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === "void-charge" ? (
        <ReasonDialog
          learnerId={learnerId}
          title={`Cancel “${dialog.charge.description}”?`}
          description="The fee stays in the records, marked cancelled, and no longer counts towards the balance."
          confirmLabel="Cancel fee"
          path={`/charges/${dialog.charge.id}/void`}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </Card>
  );
}

function Tile({ label, value, tone }: { label: string; value: string; tone?: "due" | "ok" }) {
  return (
    <div
      className={cn(
        "rounded-lg border p-2.5",
        tone === "due" && "border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40",
        tone === "ok" && "border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40",
      )}
    >
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function PaymentRow({
  payment: p,
  canAdjust,
  onRefund,
  onVoid,
}: {
  payment: Payment;
  canAdjust: boolean;
  onRefund: () => void;
  onVoid: () => void;
}) {
  return (
    <li className={cn("grid gap-1 px-3 py-2", p.voided && "text-muted-foreground")}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-0 flex-1">
          <Link href={`/dashboard/payments/${p.id}`} className="font-mono font-medium underline-offset-4 hover:underline">
            {p.receiptNo}
          </Link>
          {p.voided ? <span className="ml-2 rounded bg-muted px-1.5 text-xs">VOID</span> : null}
          <span className="block text-xs text-muted-foreground">
            {formatDay(p.paidOn)} · {METHOD_LABELS[p.method]}
            {p.reference ? ` · ref ${p.reference}` : ""}
            {p.receivedBy ? ` · by ${p.receivedBy.firstName}` : ""}
          </span>
        </span>
        <span className={cn("tabular-nums", p.voided && "line-through")}>{formatLkr(p.amountCents)}</span>
        <span className="flex gap-1">
          <Button size="icon-sm" variant="ghost" aria-label={`Receipt ${p.receiptNo}`} title="Receipt" render={<Link href={`/dashboard/payments/${p.id}`} />}>
            <Receipt />
          </Button>
          {canAdjust && !p.voided && p.netCents > 0 ? (
            <Button size="icon-sm" variant="ghost" aria-label={`Refund ${p.receiptNo}`} title="Refund" onClick={onRefund}>
              <Undo2 />
            </Button>
          ) : null}
          {canAdjust && !p.voided && p.adjustments.length === 0 ? (
            <Button size="icon-sm" variant="ghost" aria-label={`Void ${p.receiptNo}`} title="Void (entered by mistake)" onClick={onVoid}>
              <XCircle />
            </Button>
          ) : null}
        </span>
      </div>
      {p.adjustments.length ? (
        <ul className="grid gap-0.5 text-xs text-muted-foreground">
          {p.adjustments.map((adj) => (
            <li key={adj.id}>
              {adj.type === "VOID" ? "Voided" : `Refunded ${formatLkr(adj.amountCents)}${adj.method ? ` (${METHOD_LABELS[adj.method].toLowerCase()})` : ""}`} on{" "}
              {formatDay(adj.adjustedOn)}: {adj.reason}
              {adj.createdBy ? ` · ${adj.createdBy.firstName}` : ""}
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function useRefreshAccount(learnerId: string) {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ["account", learnerId] });
    queryClient.invalidateQueries({ queryKey: ["payments"] });
    queryClient.invalidateQueries({ queryKey: ["balances"] });
    queryClient.invalidateQueries({ queryKey: ["learner-timeline", learnerId] });
  };
}

function useToday() {
  const { data: me } = useMe();
  return todayIn(me?.school.timezone ?? "Asia/Colombo");
}

function MethodPicker({ value, onChange }: { value: PaymentMethod; onChange: (m: PaymentMethod) => void }) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1 text-sm font-medium">Method</legend>
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(METHOD_LABELS) as PaymentMethod[]).map((m) => (
          <label
            key={m}
            className={cn("flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm", value === m && "border-primary bg-primary/5")}
          >
            <input type="radio" name="method" className="accent-primary" checked={value === m} onChange={() => onChange(m)} />
            {METHOD_LABELS[m]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ChargeDialog({ learnerId, onClose }: { learnerId: string; onClose: () => void }) {
  const refresh = useRefreshAccount(learnerId);
  const today = useToday();
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [chargedOn, setChargedOn] = useState(today);
  const [dueOn, setDueOn] = useState("");
  const [notes, setNotes] = useState("");
  const cents = parseRupees(amount);
  const save = useMutation({
    mutationFn: () =>
      api(`/learners/${learnerId}/charges`, {
        method: "POST",
        body: { description, amountCents: cents, chargedOn, dueOn: dueOn || null, notes: notes || null },
      }),
    onSuccess: () => {
      refresh();
      toast.success("Fee added");
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a fee</DialogTitle>
          <DialogDescription>Something the learner has to pay, such as the course fee or an exam fee.</DialogDescription>
        </DialogHeader>
        <FormError messages={save.error instanceof ApiError ? save.error.messages : null} />
        <div className="grid gap-4">
          <FormField label="What for" name="description" value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Course fee (B)" />
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField
              label="Amount (Rs)"
              name="amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="45,000"
              error={amount && !cents ? "Enter an amount like 45000" : undefined}
            />
            <FormField label="Date" name="charged-on" type="date" value={chargedOn} max={today} onChange={(e) => setChargedOn(e.target.value)} />
            <FormField label="Due by (optional)" name="due-on" type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="charge-notes">Notes (optional)</Label>
            <Textarea id="charge-notes" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={description.trim().length < 2 || !cents || !chargedOn || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Adding…" : "Add fee"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PaymentDialog({ learnerId, balanceCents, onClose }: { learnerId: string; balanceCents: number; onClose: () => void }) {
  const router = useRouter();
  const refresh = useRefreshAccount(learnerId);
  const today = useToday();
  // One key per opened form: a double-click or retry records one payment.
  const [idempotencyKey] = useState(newIdempotencyKey);
  const [amount, setAmount] = useState(balanceCents > 0 ? String(balanceCents / 100) : "");
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [paidOn, setPaidOn] = useState(today);
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [duplicate, setDuplicate] = useState<string | null>(null);
  const cents = parseRupees(amount);

  const save = useMutation({
    mutationFn: (confirmDuplicate: boolean) =>
      api<Payment>(`/learners/${learnerId}/payments`, {
        method: "POST",
        body: { amountCents: cents, method, paidOn, reference: reference || null, notes: notes || null, idempotencyKey, confirmDuplicate },
      }),
    onSuccess: (p) => {
      refresh();
      toast.success(`Payment recorded: receipt ${p.receiptNo}`);
      router.push(`/dashboard/payments/${p.id}`);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.body?.code === "POSSIBLE_DUPLICATE") setDuplicate(e.message);
    },
  });
  const error = save.error instanceof ApiError && save.error.body?.code !== "POSSIBLE_DUPLICATE" ? save.error.messages : null;

  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Record a payment</DialogTitle>
          <DialogDescription>
            {balanceCents > 0 ? `Balance due: ${formatLkr(balanceCents)}. ` : ""}A receipt number is given automatically.
          </DialogDescription>
        </DialogHeader>
        <FormError messages={error} />
        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Amount (Rs)"
              name="pay-amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setDuplicate(null);
              }}
              error={amount && !cents ? "Enter an amount like 20000" : undefined}
            />
            <FormField label="Date paid" name="paid-on" type="date" value={paidOn} max={today} onChange={(e) => setPaidOn(e.target.value)} />
          </div>
          <MethodPicker
            value={method}
            onChange={(m) => {
              setMethod(m);
              setDuplicate(null);
            }}
          />
          {method === "BANK_TRANSFER" ? (
            <FormField
              label="Bank reference / slip number"
              name="reference"
              value={reference}
              maxLength={100}
              onChange={(e) => setReference(e.target.value)}
              placeholder="e.g. BOC 123456"
            />
          ) : null}
          <div className="grid gap-1.5">
            <Label htmlFor="pay-notes">Notes (optional, staff only)</Label>
            <Textarea id="pay-notes" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          {duplicate ? (
            <p role="alert" className="rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              {duplicate}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!cents || !paidOn || (method === "BANK_TRANSFER" && !reference.trim()) || save.isPending}
            onClick={() => save.mutate(!!duplicate)}
          >
            {save.isPending ? "Saving…" : duplicate ? "Record anyway" : `Record ${cents ? formatLkr(cents) : "payment"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RefundDialog({ learnerId, payment, onClose }: { learnerId: string; payment: Payment; onClose: () => void }) {
  const refresh = useRefreshAccount(learnerId);
  const today = useToday();
  const [amount, setAmount] = useState(String(payment.netCents / 100));
  const [method, setMethod] = useState<PaymentMethod>(payment.method);
  const [refundedOn, setRefundedOn] = useState(today);
  const [reason, setReason] = useState("");
  const cents = parseRupees(amount);
  const save = useMutation({
    mutationFn: () =>
      api(`/payments/${payment.id}/refunds`, { method: "POST", body: { amountCents: cents, method, refundedOn, reason } }),
    onSuccess: () => {
      refresh();
      toast.success("Refund recorded");
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Refund from {payment.receiptNo}</DialogTitle>
          <DialogDescription>Up to {formatLkr(payment.netCents)} can be refunded. The original receipt isn’t changed.</DialogDescription>
        </DialogHeader>
        <FormError messages={save.error instanceof ApiError ? save.error.messages : null} />
        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Amount (Rs)"
              name="refund-amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              error={amount && (!cents || cents > payment.netCents) ? `At most ${formatLkr(payment.netCents)}` : undefined}
            />
            <FormField label="Date" name="refunded-on" type="date" value={refundedOn} max={today} onChange={(e) => setRefundedOn(e.target.value)} />
          </div>
          <MethodPicker value={method} onChange={setMethod} />
          <div className="grid gap-1.5">
            <Label htmlFor="refund-reason">Reason</Label>
            <Textarea id="refund-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!cents || cents > payment.netCents || reason.trim().length < 3 || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? "Saving…" : "Record refund"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReasonDialog({
  learnerId,
  title,
  description,
  confirmLabel,
  path,
  onClose,
}: {
  learnerId: string;
  title: string;
  description: string;
  confirmLabel: string;
  path: string;
  onClose: () => void;
}) {
  const refresh = useRefreshAccount(learnerId);
  const [reason, setReason] = useState("");
  const save = useMutation({
    mutationFn: () => api(path, { method: "POST", body: { reason } }),
    onSuccess: () => {
      refresh();
      toast.success("Done");
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <FormError messages={save.error instanceof ApiError ? save.error.messages : null} />
        <div className="grid gap-1.5">
          <Label htmlFor="void-reason">Reason</Label>
          <Textarea id="void-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Keep it
          </Button>
          <Button variant="destructive" disabled={reason.trim().length < 3 || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Saving…" : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
