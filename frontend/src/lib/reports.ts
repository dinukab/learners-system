export interface LearnersReport {
  from: string;
  to: string;
  total: number;
  perMonth: { month: string; count: number }[];
  byStatus: Record<string, number>;
  byClass: { code: string; name: string; count: number }[];
  byDistrict: { district: string; count: number }[];
}

export interface LessonsReport {
  from: string;
  to: string;
  totals: {
    booked: number;
    completed: number;
    noShow: number;
    cancelled: number;
    minutes: number;
    noShowRate: number | null;
    cancellationRate: number | null;
  };
  perDay: { date: string; booked: number; completed: number; noShow: number; cancelled: number; minutes: number }[];
}

export interface InstructorsReport {
  instructors: {
    instructorId: string;
    name: string;
    isActive: boolean;
    completed: number;
    noShow: number;
    cancelled: number;
    upcoming: number;
    notRecorded: number;
    minutes: number;
    learners: number;
    averageRating: number | null;
    feedbackGiven: number;
  }[];
}

export interface VehiclesReport {
  vehicles: {
    vehicleId: string;
    registrationNo: string;
    name: string;
    vehicleClass: string;
    status: string;
    lessons: number;
    minutes: number;
    maintenanceCount: number;
    maintenanceCostCents: number;
    nextExpiry: { kind: string; date: string } | null;
  }[];
}

export interface FinanceReport {
  totals: {
    cashCents: number;
    bankCents: number;
    receipts: number;
    refundedCents: number;
    voidedCents: number;
    netCents: number;
    chargedCents: number;
    charges: number;
  };
  outstanding: { outstandingCents: number; learnersOwing: number };
  perDay: { date: string; cashCents: number; bankCents: number; receipts: number; refundedCents: number; voidedCents: number; netCents: number }[];
}

export interface ExamsReport {
  byType: {
    type: "WRITTEN" | "PRACTICAL" | "MOCK";
    scheduled: number;
    sat: number;
    passed: number;
    failed: number;
    absent: number;
    passRate: number | null;
    firstAttemptPassRate: number | null;
    learners: number;
    repeats: number;
  }[];
}

export interface LearningReport {
  courses: {
    courseId: string;
    title: string;
    videos: number;
    eligible: number;
    started: number;
    finished: number;
    notStarted: number;
    averagePercent: number | null;
  }[];
}

export interface Dashboard {
  today: string;
  timezone: string;
  learners: { total: number; inTraining: number; completed: number; newThisMonth: number; byStatus: Record<string, number> } | null;
  lessons: {
    total: number;
    completed: number;
    noShow: number;
    remaining: number;
    list: {
      id: string;
      startAt: string;
      status: string;
      learner: { id: string; nameWithInitials: string };
      instructor: string;
      vehicle: string | null;
    }[];
  } | null;
  exams: {
    resultsNeeded: number;
    upcoming: {
      id: string;
      type: "WRITTEN" | "PRACTICAL" | "MOCK";
      examDate: string;
      startMinute: number | null;
      vehicleClass: { code: string } | null;
      learner: { id: string; nameWithInitials: string };
    }[];
  } | null;
  finance: { receivedTodayCents: number; receivedThisMonthCents: number; outstandingCents: number; learnersOwing: number } | null;
  fleet: { total: number; available: number; inMaintenance: number; documentWarnings: number } | null;
  learning: { publishedCourses: number; learnersStarted: number; courseCompletions: number } | null;
}

/** "2026-12-05" → "5 Dec". */
export const shortDay = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });

/** "2026-12" → "Dec 2026". */
export const monthLabel = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", month: "short", year: "numeric" });

/** Groups daily rows into weeks or months when a range is long, so charts stay readable. */
export function bucket<T extends { date: string }>(rows: T[], valueOf: (r: T) => number): { key: string; label: string; value: number }[] {
  if (rows.length <= 45) return rows.map((r) => ({ key: r.date, label: shortDay(r.date), value: valueOf(r) }));
  const byMonth = rows.length > 120;
  const out = new Map<string, { key: string; label: string; value: number }>();
  for (const r of rows) {
    let key: string;
    let label: string;
    if (byMonth) {
      key = r.date.slice(0, 7);
      label = monthLabel(key);
    } else {
      const d = new Date(`${r.date}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); // Monday
      key = d.toISOString().slice(0, 10);
      label = `w/c ${shortDay(key)}`;
    }
    const entry = out.get(key) ?? { key, label, value: 0 };
    entry.value += valueOf(r);
    out.set(key, entry);
  }
  return [...out.values()];
}
