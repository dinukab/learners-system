export type PaymentMethod = "CASH" | "BANK_TRANSFER";

export interface Totals {
  chargedCents: number;
  paidCents: number;
  refundedCents: number;
  voidedCents: number;
  balanceCents: number;
}

export interface Charge {
  id: string;
  description: string;
  amountCents: number;
  chargedOn: string;
  dueOn: string | null;
  notes: string | null;
  voided: boolean;
  voidedAt: string | null;
  voidReason: string | null;
  createdAt: string;
}

export interface Adjustment {
  id: string;
  type: "VOID" | "REFUND";
  amountCents: number;
  method: PaymentMethod | null;
  adjustedOn: string;
  reason: string;
  createdBy: { firstName: string; lastName: string } | null;
  createdAt: string;
}

export interface Payment {
  id: string;
  receiptNo: string;
  amountCents: number;
  method: PaymentMethod;
  paidOn: string;
  reference: string | null;
  notes: string | null;
  receivedBy: { firstName: string; lastName: string } | null;
  createdAt: string;
  voided: boolean;
  voidReason: string | null;
  refundedCents: number;
  netCents: number;
  adjustments: Adjustment[];
}

export interface Account {
  learner: { id: string; registrationNo: string; nameWithInitials: string; fullName: string };
  summary: Totals;
  charges: Charge[];
  payments: Payment[];
}

export interface Receipt {
  payment: Payment;
  learner: { id: string; registrationNo: string; nameWithInitials: string; fullName: string };
  school: { name: string; address: string | null; phone: string | null; email: string | null; currency: string; timezone: string };
}

export interface PaymentList {
  from: string;
  to: string;
  totals: {
    count: number;
    receivedCents: number;
    byMethod: Record<PaymentMethod, number>;
    refundedCents: number;
    voidedCents: number;
    netCents: number;
  };
  payments: (Payment & { learner: { id: string; registrationNo: string; nameWithInitials: string } })[];
}

export interface Balances {
  totalOwedCents: number;
  owingCount: number;
  learners: {
    learnerId: string;
    registrationNo: string;
    nameWithInitials: string;
    phone: string | null;
    status: string;
    chargedCents: number;
    paidCents: number;
    balanceCents: number;
    lastPaidOn: string | null;
    nextDueOn: string | null;
  }[];
}

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Cash",
  BANK_TRANSFER: "Bank transfer / deposit",
};

/** 4500000 → "Rs 45,000.00". */
export function formatLkr(cents: number): string {
  const sign = cents < 0 ? "−" : "";
  return `${sign}Rs ${(Math.abs(cents) / 100).toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "45,000" / "45000.5" → cents, or null when it isn't a positive amount. */
export function parseRupees(value: string): number | null {
  const clean = value.replace(/[,\s]|^rs\.?/gi, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const cents = Math.round(Number(clean) * 100);
  return cents > 0 ? cents : null;
}

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function underThousand(n: number): string {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} Hundred`);
    n %= 100;
  }
  if (n >= 20) {
    parts.push(TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ""));
  } else if (n > 0) {
    parts.push(ONES[n]);
  }
  return parts.join(" ");
}

/** Whole number in words (thousand, million, billion). */
function numberInWords(n: number): string {
  if (n === 0) return "Zero";
  const scales: [number, string][] = [
    [1_000_000_000, "Billion"],
    [1_000_000, "Million"],
    [1_000, "Thousand"],
  ];
  const parts: string[] = [];
  for (const [size, name] of scales) {
    if (n >= size) {
      parts.push(`${underThousand(Math.floor(n / size))} ${name}`);
      n %= size;
    }
  }
  if (n > 0) parts.push(underThousand(n));
  return parts.join(" ");
}

/** 4500050 → "Forty-Five Thousand Rupees and Fifty Cents Only". */
export function amountInWords(cents: number): string {
  const rupees = Math.floor(cents / 100);
  const rest = cents % 100;
  const words = `${numberInWords(rupees)} Rupee${rupees === 1 ? "" : "s"}`;
  return `${words}${rest ? ` and ${numberInWords(rest)} Cent${rest === 1 ? "" : "s"}` : ""} Only`;
}

export const newIdempotencyKey = () => crypto.randomUUID();
