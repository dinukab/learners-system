import { describe, expect, it } from 'vitest';
import { paymentNet, todayIn, totals } from './money';

describe('totals', () => {
  it('computes the balance from charges, payments and adjustments', () => {
    const t = totals(
      [
        { amountCents: 45_000_00, voidedAt: null },
        { amountCents: 2_500_00, voidedAt: null },
        { amountCents: 9_999_00, voidedAt: new Date() }, // voided: ignored
      ],
      [
        { amountCents: 20_000_00, adjustments: [] },
        { amountCents: 10_000_00, adjustments: [{ type: 'REFUND', amountCents: 1_000_00 }] },
        { amountCents: 5_000_00, adjustments: [{ type: 'VOID', amountCents: 5_000_00 }] },
      ],
    );
    expect(t).toEqual({
      chargedCents: 47_500_00,
      paidCents: 35_000_00,
      refundedCents: 1_000_00,
      voidedCents: 5_000_00,
      balanceCents: 18_500_00,
    });
  });

  it('shows overpayment as a negative balance (credit)', () => {
    expect(totals([{ amountCents: 1000, voidedAt: null }], [{ amountCents: 1500, adjustments: [] }]).balanceCents).toBe(-500);
  });

  it('is zero with nothing recorded', () => {
    expect(totals([], []).balanceCents).toBe(0);
  });
});

describe('paymentNet', () => {
  it('subtracts refunds and voids', () => {
    expect(paymentNet({ amountCents: 10_000, adjustments: [{ amountCents: 2_500 }, { amountCents: 500 }] })).toBe(7_000);
  });
});

describe('todayIn', () => {
  it('uses the school time zone', () => {
    // 20:00 UTC on 1 Dec is already 2 Dec in Colombo (+05:30).
    expect(todayIn('Asia/Colombo', new Date('2026-12-01T20:00:00Z'))).toBe('2026-12-02');
    expect(todayIn('UTC', new Date('2026-12-01T20:00:00Z'))).toBe('2026-12-01');
  });
});
