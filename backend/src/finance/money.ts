export interface Totals {
  chargedCents: number;
  paidCents: number;
  refundedCents: number;
  voidedCents: number;
  /** What the learner still owes; negative means the school owes them (credit). */
  balanceCents: number;
}

/**
 * Balance = charges (not voided) − payments + refunds + voids.
 * A void cancels a payment entered by mistake; a refund gives money back.
 */
export function totals(
  charges: { amountCents: number; voidedAt: Date | null }[],
  payments: { amountCents: number; adjustments: { type: 'VOID' | 'REFUND'; amountCents: number }[] }[],
): Totals {
  const chargedCents = charges.filter((c) => !c.voidedAt).reduce((s, c) => s + c.amountCents, 0);
  const paidCents = payments.reduce((s, p) => s + p.amountCents, 0);
  let refundedCents = 0;
  let voidedCents = 0;
  for (const p of payments) {
    for (const a of p.adjustments) {
      if (a.type === 'VOID') voidedCents += a.amountCents;
      else refundedCents += a.amountCents;
    }
  }
  return {
    chargedCents,
    paidCents,
    refundedCents,
    voidedCents,
    balanceCents: chargedCents - paidCents + refundedCents + voidedCents,
  };
}

/** What is left of a payment after refunds and a void. */
export function paymentNet(p: { amountCents: number; adjustments: { amountCents: number }[] }): number {
  return p.amountCents - p.adjustments.reduce((s, a) => s + a.amountCents, 0);
}

/** Today's date (YYYY-MM-DD) in a time zone. */
export function todayIn(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
