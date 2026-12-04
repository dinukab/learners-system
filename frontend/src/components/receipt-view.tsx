"use client";

import { SchoolLogo } from "@/components/school-logo";
import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDay } from "@/lib/exams";
import { METHOD_LABELS, amountInWords, formatLkr, type Receipt } from "@/lib/finance";

/** A printable payment receipt (A5-ish), used by staff and the learner portal. */
export function ReceiptView({ receipt, backHref, backLabel }: { receipt: Receipt; backHref: string; backLabel: string }) {
  const { payment: p, learner, school } = receipt;
  const refunds = p.adjustments.filter((a) => a.type === "REFUND");
  return (
    <>
      <div className="no-print mx-auto mb-4 flex max-w-[148mm] items-center justify-between gap-2">
        <Link href={backHref} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> {backLabel}
        </Link>
        <Button onClick={() => window.print()}>
          <Printer /> Print
        </Button>
      </div>
      <article className="relative mx-auto max-w-[148mm] overflow-hidden bg-white p-8 text-[13px] leading-relaxed text-black shadow-sm ring-1 ring-black/10 print:p-0 print:shadow-none print:ring-0">
        {p.voided ? (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 grid -rotate-12 place-items-center text-7xl font-black tracking-widest text-red-600/25"
          >
            VOID
          </span>
        ) : null}
        <header className="mb-4 border-b-2 border-black pb-3 text-center">
          <SchoolLogo size={72} className="mx-auto mb-1" />
          <h1 className="text-lg font-bold">{school.name}</h1>
          {school.address ? <p>{school.address}</p> : null}
          {school.phone || school.email ? <p>{[school.phone, school.email].filter(Boolean).join(" · ")}</p> : null}
          <p className="mt-2 text-base font-semibold tracking-wide">PAYMENT RECEIPT</p>
        </header>
        <dl className="grid grid-cols-[9rem_1fr] gap-y-1.5">
          <dt>Receipt No.</dt>
          <dd className="font-mono font-semibold">{p.receiptNo}</dd>
          <dt>Date</dt>
          <dd>{formatDay(p.paidOn)}</dd>
          <dt>Received from</dt>
          <dd>
            {learner.fullName}
            <span className="block text-xs">Reg. No. {learner.registrationNo}</span>
          </dd>
          <dt>Amount</dt>
          <dd className="text-base font-bold">{formatLkr(p.amountCents)}</dd>
          <dt>In words</dt>
          <dd className="italic">{amountInWords(p.amountCents)}</dd>
          <dt>Paid by</dt>
          <dd>
            {METHOD_LABELS[p.method]}
            {p.reference ? ` (ref. ${p.reference})` : ""}
          </dd>
        </dl>
        {refunds.length || p.voided ? (
          <div className="mt-4 border-t border-dashed border-black/40 pt-2 text-xs">
            {p.voided ? <p>This receipt is void: {p.voidReason}</p> : null}
            {refunds.map((r) => (
              <p key={r.id}>
                Refunded {formatLkr(r.amountCents)} on {formatDay(r.adjustedOn)}: {r.reason}
              </p>
            ))}
          </div>
        ) : null}
        <footer className="mt-10 flex items-end justify-between gap-4">
          <p className="text-xs">
            {p.receivedBy ? `Received by ${p.receivedBy.firstName} ${p.receivedBy.lastName}` : ""}
          </p>
          <p className="w-40 border-t border-black pt-1 text-center text-xs">Signature</p>
        </footer>
      </article>
    </>
  );
}
