import { z } from 'zod';

const isoDate = z.iso.date();
const reason = z.string().trim().min(3, 'Give a reason (at least 3 characters)').max(500);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));
/** Up to LKR 10,000,000 per entry. */
const amountCents = z.int().min(1, 'Enter an amount').max(10_000_000_00);
const method = z.enum(['CASH', 'BANK_TRANSFER']);

export const createChargeSchema = z.object({
  description: z.string().trim().min(2).max(200),
  amountCents,
  chargedOn: isoDate.optional(),
  dueOn: isoDate.nullish(),
  notes: optionalText(1000),
});
export type CreateCharge = z.infer<typeof createChargeSchema>;

export const voidSchema = z.object({ reason });
export type VoidInput = z.infer<typeof voidSchema>;

export const createPaymentSchema = z
  .object({
    amountCents,
    method,
    paidOn: isoDate.optional(),
    reference: optionalText(100),
    notes: optionalText(1000),
    /** A fresh UUID per payment form; resending it returns the first payment. */
    idempotencyKey: z.uuid(),
    /** Record it even though a similar payment was just recorded. */
    confirmDuplicate: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    if (v.method === 'BANK_TRANSFER' && !v.reference) {
      ctx.addIssue({ code: 'custom', path: ['reference'], message: 'Enter the bank reference or slip number' });
    }
  });
export type CreatePayment = z.infer<typeof createPaymentSchema>;

export const refundSchema = z.object({
  amountCents,
  method,
  refundedOn: isoDate.optional(),
  reason,
});
export type RefundInput = z.infer<typeof refundSchema>;

export const listPaymentsSchema = z
  .object({
    from: isoDate,
    to: isoDate,
    method: method.optional(),
  })
  .refine((v) => v.from <= v.to, { message: '"from" must be on or before "to"', path: ['to'] })
  .refine((v) => (Date.parse(v.to) - Date.parse(v.from)) / 86_400_000 <= 366, {
    message: 'Choose at most one year',
    path: ['to'],
  });
export type ListPayments = z.infer<typeof listPaymentsSchema>;
