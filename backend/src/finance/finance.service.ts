import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { Prisma } from '../generated/prisma/client';
import { paymentNet, todayIn, totals } from './money';
import { NotificationsService } from '../notifications/notifications.service';
import { formatLkr } from '../notifications/format';
import type { CreateCharge, CreatePayment, ListPayments, RefundInput, VoidInput } from './finance.schemas';

type Tx = Prisma.TransactionClient;

const person = { select: { firstName: true, lastName: true } } as const;

const paymentInclude = {
  receivedBy: person,
  adjustments: { include: { createdBy: person }, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.PaymentInclude;

type PaymentRow = Prisma.PaymentGetPayload<{ include: typeof paymentInclude }>;
type ChargeRow = Prisma.ChargeGetPayload<object>;

/** A second payment of the same amount and method within this window needs confirming. */
const DUPLICATE_WINDOW_MS = 10 * 60_000;

const dateOnly = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export function toChargeDto(c: ChargeRow) {
  return {
    id: c.id,
    description: c.description,
    amountCents: c.amountCents,
    chargedOn: dateOnly(c.chargedOn),
    dueOn: dateOnly(c.dueOn),
    notes: c.notes,
    voided: !!c.voidedAt,
    voidedAt: c.voidedAt,
    voidReason: c.voidReason,
    createdAt: c.createdAt,
  };
}

export function toPaymentDto(p: PaymentRow, { internal = true } = {}) {
  const voided = p.adjustments.find((a) => a.type === 'VOID');
  return {
    id: p.id,
    receiptNo: p.receiptNo,
    amountCents: p.amountCents,
    method: p.method,
    paidOn: dateOnly(p.paidOn),
    reference: p.reference,
    notes: internal ? p.notes : null,
    receivedBy: p.receivedBy,
    createdAt: p.createdAt,
    voided: !!voided,
    voidReason: voided?.reason ?? null,
    refundedCents: p.adjustments.filter((a) => a.type === 'REFUND').reduce((s, a) => s + a.amountCents, 0),
    netCents: paymentNet(p),
    adjustments: p.adjustments.map((a) => ({
      id: a.id,
      type: a.type,
      amountCents: a.amountCents,
      method: a.method,
      adjustedOn: dateOnly(a.adjustedOn),
      reason: a.reason,
      createdBy: internal ? a.createdBy : null,
      createdAt: a.createdAt,
    })),
  };
}

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auth: AuthenticationContext,
    private readonly notifications: NotificationsService,
  ) {}

  // ─── Learner account ─────────────────────────────────────────────────────

  async account(learnerId: string, { internal = true } = {}) {
    const actor = this.auth.requireUser();
    const learner = await this.prisma.learner.findFirst({
      where: { id: learnerId, schoolId: actor.schoolId, deletedAt: null },
      select: { id: true, registrationNo: true, nameWithInitials: true, fullName: true },
    });
    if (!learner) throw new NotFoundException('Learner not found');
    const [charges, payments] = await Promise.all([
      this.prisma.charge.findMany({ where: { learnerId }, orderBy: [{ chargedOn: 'desc' }, { createdAt: 'desc' }] }),
      this.prisma.payment.findMany({
        where: { learnerId },
        include: paymentInclude,
        orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }],
      }),
    ]);
    return {
      learner,
      summary: totals(charges, payments),
      charges: charges.map(toChargeDto),
      payments: payments.map((p) => toPaymentDto(p, { internal })),
    };
  }

  async myAccount() {
    const learnerId = await this.portalLearnerId();
    return this.account(learnerId, { internal: false });
  }

  async addCharge(learnerId: string, input: CreateCharge) {
    const actor = this.auth.requireUser();
    await this.assertLearner(learnerId);
    const chargedOn = input.chargedOn ?? (await this.schoolToday());
    await this.prisma.$transaction(async (tx) => {
      const charge = await tx.charge.create({
        data: {
          schoolId: actor.schoolId,
          learnerId,
          description: input.description,
          amountCents: input.amountCents,
          chargedOn: new Date(chargedOn),
          dueOn: input.dueOn ? new Date(input.dueOn) : null,
          notes: input.notes,
          createdById: actor.id,
        },
      });
      await this.audit.record(
        {
          action: 'finance.charge_added',
          entityType: 'learner',
          entityId: learnerId,
          after: { chargeId: charge.id, description: input.description, amountCents: input.amountCents, chargedOn },
        },
        tx,
      );
    });
    return this.account(learnerId);
  }

  async voidCharge(chargeId: string, { reason }: VoidInput) {
    const actor = this.auth.requireUser();
    const charge = await this.prisma.charge.findFirst({ where: { id: chargeId, schoolId: actor.schoolId } });
    if (!charge) throw new NotFoundException('Charge not found');
    if (charge.voidedAt) throw new ConflictException('This charge is already cancelled');
    await this.prisma.$transaction(async (tx) => {
      // Guard against two people cancelling at once.
      const { count } = await tx.charge.updateMany({
        where: { id: chargeId, voidedAt: null },
        data: { voidedAt: new Date(), voidedById: actor.id, voidReason: reason },
      });
      if (count === 0) throw new ConflictException('This charge is already cancelled');
      await this.audit.record(
        {
          action: 'finance.charge_voided',
          entityType: 'learner',
          entityId: charge.learnerId,
          before: { chargeId, description: charge.description, amountCents: charge.amountCents },
          after: { reason },
        },
        tx,
      );
    });
    return this.account(charge.learnerId);
  }

  // ─── Payments ────────────────────────────────────────────────────────────

  async recordPayment(learnerId: string, input: CreatePayment) {
    const actor = this.auth.requireUser();
    await this.assertLearner(learnerId);

    // The same form submitted twice (double-click, retry) returns the first payment.
    const replay = await this.findByKey(actor.schoolId, input.idempotencyKey);
    if (replay) return this.replayed(replay, learnerId);

    if (!input.confirmDuplicate) {
      const recent = await this.prisma.payment.findFirst({
        where: {
          learnerId,
          amountCents: input.amountCents,
          method: input.method,
          createdAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
          adjustments: { none: { type: 'VOID' } },
        },
        select: { receiptNo: true },
      });
      if (recent) {
        throw new ConflictException({
          code: 'POSSIBLE_DUPLICATE',
          message: `A payment of the same amount and method was recorded a few minutes ago (receipt ${recent.receiptNo}). Record this one too?`,
        });
      }
    }

    const paidOn = input.paidOn ?? (await this.schoolToday());
    const year = Number(paidOn.slice(0, 4));
    try {
      const payment = await this.prisma.$transaction(async (tx) => {
        const seq = await this.nextReceiptSeq(tx, actor.schoolId, year);
        const created = await tx.payment.create({
          data: {
            schoolId: actor.schoolId,
            learnerId,
            receiptNo: `R${year}/${String(seq).padStart(5, '0')}`,
            receiptYear: year,
            receiptSeq: seq,
            amountCents: input.amountCents,
            method: input.method,
            paidOn: new Date(paidOn),
            reference: input.reference,
            notes: input.notes,
            receivedById: actor.id,
            idempotencyKey: input.idempotencyKey,
          },
          include: paymentInclude,
        });
        await this.audit.record(
          {
            action: 'finance.payment_recorded',
            entityType: 'learner',
            entityId: learnerId,
            after: {
              paymentId: created.id,
              receiptNo: created.receiptNo,
              amountCents: input.amountCents,
              method: input.method,
              paidOn,
              reference: input.reference,
            },
          },
          tx,
        );
        return created;
      });
      const learner = await this.prisma.learner.findUnique({ where: { id: learnerId }, select: { userId: true } });
      await this.notifications.notify({
        schoolId: actor.schoolId,
        userIds: [learner?.userId],
        type: 'payment.recorded',
        title: 'Payment received',
        body: `We received ${formatLkr(payment.amountCents)} (receipt ${payment.receiptNo}). Thank you!`,
        link: `/portal/payments/${payment.id}`,
        email: true,
      });
      return toPaymentDto(payment);
    } catch (error) {
      // Two identical submissions raced: the other one won, return it.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const winner = await this.findByKey(actor.schoolId, input.idempotencyKey);
        if (winner) return this.replayed(winner, learnerId);
      }
      throw error;
    }
  }

  /** Receipt data for staff. */
  async payment(paymentId: string) {
    const actor = this.auth.requireUser();
    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, schoolId: actor.schoolId },
      include: paymentInclude,
    });
    if (!payment) throw new NotFoundException('Payment not found');
    return this.receipt(payment, true);
  }

  /** Receipt data for the learner who paid. */
  async myPayment(paymentId: string) {
    const learnerId = await this.portalLearnerId();
    const payment = await this.prisma.payment.findFirst({ where: { id: paymentId, learnerId }, include: paymentInclude });
    if (!payment) throw new NotFoundException('Payment not found');
    return this.receipt(payment, false);
  }

  async voidPayment(paymentId: string, { reason }: VoidInput) {
    const actor = this.auth.requireUser();
    const adjustedOn = await this.schoolToday();
    await this.prisma.$transaction(async (tx) => {
      // Lock the payment so a void and a refund can't happen together.
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM payments WHERE id = ${paymentId}::uuid AND school_id = ${actor.schoolId}::uuid FOR UPDATE`;
      if (locked.length === 0) throw new NotFoundException('Payment not found');
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { adjustments: true } });
      if (payment.adjustments.some((a) => a.type === 'VOID')) throw new ConflictException('This payment is already voided');
      if (payment.adjustments.length > 0) {
        throw new ConflictException('This payment has refunds, so it can’t be voided. Refund the rest instead.');
      }
      await tx.paymentAdjustment.create({
        data: {
          paymentId,
          type: 'VOID',
          amountCents: payment.amountCents,
          adjustedOn: new Date(adjustedOn),
          reason,
          createdById: actor.id,
        },
      });
      await this.audit.record(
        {
          action: 'finance.payment_voided',
          entityType: 'learner',
          entityId: payment.learnerId,
          before: { paymentId, receiptNo: payment.receiptNo, amountCents: payment.amountCents },
          after: { reason },
        },
        tx,
      );
    });
    return this.payment(paymentId);
  }

  async refund(paymentId: string, input: RefundInput) {
    const actor = this.auth.requireUser();
    const refundedOn = input.refundedOn ?? (await this.schoolToday());
    const learnerId = await this.prisma.$transaction(async (tx) => {
      // Lock the payment so two refunds can't both pass the limit check.
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM payments WHERE id = ${paymentId}::uuid AND school_id = ${actor.schoolId}::uuid FOR UPDATE`;
      if (locked.length === 0) throw new NotFoundException('Payment not found');
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { adjustments: true } });
      if (payment.adjustments.some((a) => a.type === 'VOID')) throw new ConflictException('A voided payment can’t be refunded');
      const left = paymentNet(payment);
      if (input.amountCents > left) {
        throw new BadRequestException(`You can refund at most ${(left / 100).toFixed(2)} from this payment`);
      }
      await tx.paymentAdjustment.create({
        data: {
          paymentId,
          type: 'REFUND',
          amountCents: input.amountCents,
          method: input.method,
          adjustedOn: new Date(refundedOn),
          reason: input.reason,
          createdById: actor.id,
        },
      });
      await this.audit.record(
        {
          action: 'finance.payment_refunded',
          entityType: 'learner',
          entityId: payment.learnerId,
          after: {
            paymentId,
            receiptNo: payment.receiptNo,
            amountCents: input.amountCents,
            method: input.method,
            refundedOn,
            reason: input.reason,
          },
        },
        tx,
      );
      return payment.learnerId;
    });
    return { payment: (await this.payment(paymentId)).payment, account: await this.account(learnerId) };
  }

  // ─── School-wide lists ───────────────────────────────────────────────────

  /** Payments received in a date range, with totals per method (daily cash summary). */
  async listPayments(query: ListPayments) {
    const actor = this.auth.requireUser();
    const range = { gte: new Date(query.from), lte: new Date(query.to) };
    const [payments, adjustments] = await Promise.all([
      this.prisma.payment.findMany({
        where: { schoolId: actor.schoolId, paidOn: range, ...(query.method ? { method: query.method } : {}) },
        include: { ...paymentInclude, learner: { select: { id: true, registrationNo: true, nameWithInitials: true } } },
        orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }],
        take: 2000,
      }),
      this.prisma.paymentAdjustment.findMany({
        where: { adjustedOn: range, payment: { schoolId: actor.schoolId } },
        select: { type: true, amountCents: true, method: true, payment: { select: { method: true } } },
      }),
    ]);
    const byMethod = { CASH: 0, BANK_TRANSFER: 0 };
    for (const p of payments) byMethod[p.method] += p.amountCents;
    const refunds = adjustments.filter((a) => a.type === 'REFUND' && (!query.method || a.method === query.method));
    const voids = adjustments.filter((a) => a.type === 'VOID' && (!query.method || a.payment.method === query.method));
    const receivedCents = byMethod.CASH + byMethod.BANK_TRANSFER;
    const refundedCents = refunds.reduce((s, a) => s + a.amountCents, 0);
    const voidedCents = voids.reduce((s, a) => s + a.amountCents, 0);
    return {
      from: query.from,
      to: query.to,
      totals: {
        count: payments.length,
        receivedCents,
        byMethod,
        refundedCents,
        voidedCents,
        netCents: receivedCents - refundedCents - voidedCents,
      },
      payments: payments.map((p) => ({ ...toPaymentDto(p), learner: p.learner })),
    };
  }

  /** Learners who owe money (or are owed it), largest first. */
  async balances() {
    const actor = this.auth.requireUser();
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        registration_no: string;
        name_with_initials: string;
        mobile: string | null;
        telephone: string | null;
        status: string;
        charged: bigint;
        paid: bigint;
        adjusted: bigint;
        last_paid_on: Date | null;
        next_due_on: Date | null;
      }[]
    >`
      WITH c AS (
        SELECT learner_id, SUM(amount_cents) AS total, MIN(due_on) AS next_due
        FROM charges WHERE school_id = ${actor.schoolId}::uuid AND voided_at IS NULL GROUP BY learner_id
      ), p AS (
        SELECT learner_id, SUM(amount_cents) AS total, MAX(paid_on) AS last_paid
        FROM payments WHERE school_id = ${actor.schoolId}::uuid GROUP BY learner_id
      ), a AS (
        SELECT pay.learner_id, SUM(adj.amount_cents) AS total
        FROM payment_adjustments adj JOIN payments pay ON pay.id = adj.payment_id
        WHERE pay.school_id = ${actor.schoolId}::uuid GROUP BY pay.learner_id
      )
      SELECT l.id, l.registration_no, l.name_with_initials, l.mobile, l.telephone, l.status::text AS status,
             COALESCE(c.total, 0) AS charged, COALESCE(p.total, 0) AS paid, COALESCE(a.total, 0) AS adjusted,
             p.last_paid AS last_paid_on, c.next_due AS next_due_on
      FROM learners l
      LEFT JOIN c ON c.learner_id = l.id
      LEFT JOIN p ON p.learner_id = l.id
      LEFT JOIN a ON a.learner_id = l.id
      WHERE l.school_id = ${actor.schoolId}::uuid AND l.deleted_at IS NULL
        AND COALESCE(c.total, 0) - COALESCE(p.total, 0) + COALESCE(a.total, 0) <> 0
      ORDER BY COALESCE(c.total, 0) - COALESCE(p.total, 0) + COALESCE(a.total, 0) DESC
      LIMIT 1000`;
    const learners = rows.map((r) => {
      const chargedCents = Number(r.charged);
      const paidCents = Number(r.paid) - Number(r.adjusted);
      return {
        learnerId: r.id,
        registrationNo: r.registration_no,
        nameWithInitials: r.name_with_initials,
        phone: r.mobile ?? r.telephone,
        status: r.status,
        chargedCents,
        paidCents,
        balanceCents: chargedCents - paidCents,
        lastPaidOn: dateOnly(r.last_paid_on),
        nextDueOn: dateOnly(r.next_due_on),
      };
    });
    const owing = learners.filter((l) => l.balanceCents > 0);
    return {
      totalOwedCents: owing.reduce((s, l) => s + l.balanceCents, 0),
      owingCount: owing.length,
      learners,
    };
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────

  private async receipt(payment: PaymentRow, internal: boolean) {
    const [learner, school] = await Promise.all([
      this.prisma.learner.findUniqueOrThrow({
        where: { id: payment.learnerId },
        select: { id: true, registrationNo: true, nameWithInitials: true, fullName: true },
      }),
      this.prisma.school.findUniqueOrThrow({
        where: { id: payment.schoolId },
        select: { name: true, address: true, phone: true, email: true, currency: true, timezone: true },
      }),
    ]);
    return { payment: toPaymentDto(payment, { internal }), learner, school };
  }

  private replayed(payment: PaymentRow, learnerId: string) {
    if (payment.learnerId !== learnerId) {
      throw new ConflictException('This form was already used for another learner. Reload the page and try again.');
    }
    return toPaymentDto(payment);
  }

  private findByKey(schoolId: string, idempotencyKey: string) {
    return this.prisma.payment.findUnique({
      where: { schoolId_idempotencyKey: { schoolId, idempotencyKey } },
      include: paymentInclude,
    });
  }

  private async assertLearner(learnerId: string) {
    const actor = this.auth.requireUser();
    const found = await this.prisma.learner.count({ where: { id: learnerId, schoolId: actor.schoolId, deletedAt: null } });
    if (!found) throw new NotFoundException('Learner not found');
  }

  private async portalLearnerId(): Promise<string> {
    const actor = this.auth.requireUser();
    const learner = await this.prisma.learner.findFirst({
      where: { userId: actor.id, schoolId: actor.schoolId, deletedAt: null },
      select: { id: true },
    });
    if (!learner) throw new NotFoundException('No learner record is linked to your account');
    return learner.id;
  }

  private async schoolToday(): Promise<string> {
    const actor = this.auth.requireUser();
    const school = await this.prisma.school.findUniqueOrThrow({ where: { id: actor.schoolId }, select: { timezone: true } });
    return todayIn(school.timezone);
  }

  /** Atomic per-school, per-year receipt counter; rolls back with the transaction. */
  private async nextReceiptSeq(tx: Tx, schoolId: string, year: number): Promise<number> {
    const rows = await tx.$queryRaw<{ last_seq: number }[]>`
      INSERT INTO receipt_counters (school_id, year, last_seq)
      VALUES (${schoolId}::uuid, ${year}, 1)
      ON CONFLICT (school_id, year)
      DO UPDATE SET last_seq = receipt_counters.last_seq + 1
      RETURNING last_seq`;
    return Number(rows[0].last_seq);
  }
}
