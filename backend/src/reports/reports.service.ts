import { Injectable } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from '../auth/auth-user';
import type { PermissionKey } from '../rbac/permissions';
import { addDays, zonedToUtc } from '../scheduling/zoned-time';
import { todayIn } from '../finance/money';
import { countedLessons, STUDY_STATUSES } from '../learning/courses.service';
import type { Range } from './reports.schemas';

const n = (v: bigint | number | null | undefined) => Number(v ?? 0);
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);

/** Every day from `from` to `to`, so charts have no gaps. */
function days(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 800; d = addDays(d, 1)) out.push(d);
  return out;
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  // ─── Dashboard ───────────────────────────────────────────────────────────

  /** The staff home page. Each section appears only for staff allowed to see it. */
  async dashboard() {
    const actor = this.auth.requireUser();
    const can = (p: PermissionKey) => actor.isSuperAdmin || actor.permissions.includes(p);
    const { timezone } = await this.school(actor.schoolId);
    const today = todayIn(timezone);
    const monthStart = `${today.slice(0, 8)}01`;
    const dayStart = zonedToUtc(today, 0, timezone);
    const dayEnd = zonedToUtc(addDays(today, 1), 0, timezone);

    const [learners, lessons, exams, finance, fleet, learning] = await Promise.all([
      can('learner.read') ? this.learnerKpis(actor, monthStart) : null,
      can('booking.read') ? this.todayLessons(actor, dayStart, dayEnd) : null,
      can('exam.read') ? this.examKpis(actor, today) : null,
      can('payment.read') ? this.financeKpis(actor, today, monthStart) : null,
      can('vehicle.read') ? this.fleetKpis(actor, today) : null,
      can('learning.progress.read') ? this.learningKpis(actor) : null,
    ]);
    return { today, timezone, learners, lessons, exams, finance, fleet, learning };
  }

  private async learnerKpis(actor: AuthUser, monthStart: string) {
    const [byStatus, newThisMonth] = await Promise.all([
      this.prisma.learner.groupBy({ by: ['status'], where: { schoolId: actor.schoolId, deletedAt: null }, _count: true }),
      this.prisma.learner.count({ where: { schoolId: actor.schoolId, deletedAt: null, registeredOn: { gte: new Date(monthStart) } } }),
    ]);
    const counts = Object.fromEntries(byStatus.map((s) => [s.status, s._count])) as Record<string, number>;
    return {
      total: byStatus.reduce((s, r) => s + r._count, 0),
      inTraining: (counts.REGISTERED ?? 0) + (counts.ACTIVE ?? 0),
      completed: counts.COMPLETED ?? 0,
      newThisMonth,
      byStatus: counts,
    };
  }

  private async todayLessons(actor: AuthUser, dayStart: Date, dayEnd: Date) {
    const rows = await this.prisma.booking.findMany({
      where: { schoolId: actor.schoolId, startAt: { gte: dayStart, lt: dayEnd }, status: { not: 'CANCELLED' } },
      select: {
        id: true,
        startAt: true,
        endAt: true,
        status: true,
        learner: { select: { id: true, nameWithInitials: true } },
        instructor: { select: { user: { select: { firstName: true } } } },
        vehicle: { select: { registrationNo: true } },
      },
      orderBy: { startAt: 'asc' },
    });
    return {
      total: rows.length,
      completed: rows.filter((r) => r.status === 'COMPLETED').length,
      noShow: rows.filter((r) => r.status === 'NO_SHOW').length,
      remaining: rows.filter((r) => r.status === 'CONFIRMED' && r.endAt > new Date()).length,
      list: rows.slice(0, 30).map((r) => ({
        id: r.id,
        startAt: r.startAt,
        status: r.status,
        learner: r.learner,
        instructor: r.instructor.user.firstName,
        vehicle: r.vehicle?.registrationNo ?? null,
      })),
    };
  }

  private async examKpis(actor: AuthUser, today: string) {
    const [upcoming, resultsNeeded] = await Promise.all([
      this.prisma.exam.findMany({
        where: {
          schoolId: actor.schoolId,
          result: 'SCHEDULED',
          examDate: { gte: new Date(today), lte: new Date(addDays(today, 14)) },
        },
        select: {
          id: true,
          type: true,
          examDate: true,
          startMinute: true,
          vehicleClass: { select: { code: true } },
          learner: { select: { id: true, nameWithInitials: true } },
        },
        orderBy: [{ examDate: 'asc' }, { startMinute: 'asc' }],
        take: 20,
      }),
      this.prisma.exam.count({ where: { schoolId: actor.schoolId, result: 'SCHEDULED', examDate: { lt: new Date(today) } } }),
    ]);
    return {
      resultsNeeded,
      upcoming: upcoming.map((e) => ({ ...e, examDate: dateOnly(e.examDate) })),
    };
  }

  private async financeKpis(actor: AuthUser, today: string, monthStart: string) {
    const [received, outstanding] = await Promise.all([
      this.prisma.$queryRaw<{ today: bigint; month: bigint }[]>`
        SELECT
          COALESCE(SUM(p.amount_cents) FILTER (WHERE p.paid_on = ${new Date(today)}::date), 0)
            - COALESCE((SELECT SUM(a.amount_cents) FROM payment_adjustments a JOIN payments pp ON pp.id = a.payment_id
                        WHERE pp.school_id = ${actor.schoolId}::uuid AND a.adjusted_on = ${new Date(today)}::date), 0) AS today,
          COALESCE(SUM(p.amount_cents) FILTER (WHERE p.paid_on >= ${new Date(monthStart)}::date), 0)
            - COALESCE((SELECT SUM(a.amount_cents) FROM payment_adjustments a JOIN payments pp ON pp.id = a.payment_id
                        WHERE pp.school_id = ${actor.schoolId}::uuid AND a.adjusted_on >= ${new Date(monthStart)}::date), 0) AS month
        FROM payments p WHERE p.school_id = ${actor.schoolId}::uuid AND p.paid_on >= ${new Date(monthStart)}::date`,
      this.outstanding(actor.schoolId),
    ]);
    return {
      receivedTodayCents: n(received[0]?.today),
      receivedThisMonthCents: n(received[0]?.month),
      ...outstanding,
    };
  }

  private async fleetKpis(actor: AuthUser, today: string) {
    const limit = new Date(addDays(today, 30));
    const vehicles = await this.prisma.vehicle.findMany({
      where: { schoolId: actor.schoolId, deletedAt: null, status: { not: 'RETIRED' } },
      select: { status: true, insuranceExpiry: true, revenueLicenceExpiry: true, emissionTestExpiry: true },
    });
    const soon = (d: Date | null) => !!d && d <= limit;
    return {
      total: vehicles.length,
      available: vehicles.filter((v) => v.status === 'AVAILABLE').length,
      inMaintenance: vehicles.filter((v) => v.status === 'MAINTENANCE').length,
      documentWarnings: vehicles.filter((v) => soon(v.insuranceExpiry) || soon(v.revenueLicenceExpiry) || soon(v.emissionTestExpiry))
        .length,
    };
  }

  private async learningKpis(actor: AuthUser) {
    const courses = await this.learning(actor.schoolId);
    return {
      publishedCourses: courses.length,
      learnersStarted: new Set(courses.flatMap((c) => c.startedIds)).size,
      courseCompletions: courses.reduce((s, c) => s + c.finished, 0),
    };
  }

  // ─── Reports ─────────────────────────────────────────────────────────────

  async learnersReport({ from, to }: Range) {
    const actor = this.auth.requireUser();
    const range = { gte: new Date(from), lte: new Date(to) };
    const [registered, byStatus, byClass, byDistrict] = await Promise.all([
      this.prisma.$queryRaw<{ month: string; count: bigint }[]>`
        SELECT to_char(registered_on, 'YYYY-MM') AS month, COUNT(*) AS count
        FROM learners WHERE school_id = ${actor.schoolId}::uuid AND deleted_at IS NULL
          AND registered_on BETWEEN ${new Date(from)}::date AND ${new Date(to)}::date
        GROUP BY 1 ORDER BY 1`,
      this.prisma.learner.groupBy({ by: ['status'], where: { schoolId: actor.schoolId, deletedAt: null, registeredOn: range }, _count: true }),
      this.prisma.$queryRaw<{ code: string; name: string; count: bigint }[]>`
        SELECT vc.code, vc.name, COUNT(*) AS count
        FROM learner_vehicle_classes lvc
        JOIN learners l ON l.id = lvc.learner_id
        JOIN vehicle_classes vc ON vc.id = lvc.vehicle_class_id
        WHERE l.school_id = ${actor.schoolId}::uuid AND l.deleted_at IS NULL
          AND l.registered_on BETWEEN ${new Date(from)}::date AND ${new Date(to)}::date
        GROUP BY vc.code, vc.name, vc.sort_order ORDER BY vc.sort_order`,
      this.prisma.learner.groupBy({
        by: ['district'],
        where: { schoolId: actor.schoolId, deletedAt: null, registeredOn: range },
        _count: true,
        orderBy: { _count: { district: 'desc' } },
      }),
    ]);
    const months = new Map(registered.map((r) => [r.month, n(r.count)]));
    const monthList: { month: string; count: number }[] = [];
    for (let m = from.slice(0, 7); m <= to.slice(0, 7); ) {
      monthList.push({ month: m, count: months.get(m) ?? 0 });
      const [y, mm] = m.split('-').map(Number);
      m = mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, '0')}`;
    }
    return {
      from,
      to,
      total: monthList.reduce((s, r) => s + r.count, 0),
      perMonth: monthList,
      byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
      byClass: byClass.map((r) => ({ code: r.code, name: r.name, count: n(r.count) })),
      byDistrict: byDistrict.map((r) => ({ district: r.district, count: r._count })),
    };
  }

  async lessonsReport({ from, to }: Range) {
    const actor = this.auth.requireUser();
    const { timezone } = await this.school(actor.schoolId);
    const start = zonedToUtc(from, 0, timezone);
    const end = zonedToUtc(addDays(to, 1), 0, timezone);
    const rows = await this.prisma.$queryRaw<
      { day: Date; status: string; count: bigint; minutes: bigint }[]
    >`
      SELECT (start_at AT TIME ZONE ${timezone})::date AS day, status::text AS status,
             COUNT(*) AS count, COALESCE(SUM(actual_minutes), 0) AS minutes
      FROM bookings
      WHERE school_id = ${actor.schoolId}::uuid AND start_at >= ${start} AND start_at < ${end}
      GROUP BY 1, 2`;
    const byDay = new Map<string, { date: string; booked: number; completed: number; noShow: number; cancelled: number; minutes: number }>();
    for (const d of days(from, to)) byDay.set(d, { date: d, booked: 0, completed: 0, noShow: 0, cancelled: 0, minutes: 0 });
    for (const r of rows) {
      const row = byDay.get(dateOnly(r.day));
      if (!row) continue;
      const count = n(r.count);
      if (r.status === 'CANCELLED') row.cancelled += count;
      else row.booked += count;
      if (r.status === 'COMPLETED') row.completed += count;
      if (r.status === 'NO_SHOW') row.noShow += count;
      row.minutes += n(r.minutes);
    }
    const perDay = [...byDay.values()];
    const sum = (k: 'booked' | 'completed' | 'noShow' | 'cancelled' | 'minutes') => perDay.reduce((s, r) => s + r[k], 0);
    const totals = {
      booked: sum('booked'),
      completed: sum('completed'),
      noShow: sum('noShow'),
      cancelled: sum('cancelled'),
      minutes: sum('minutes'),
    };
    return {
      from,
      to,
      totals: {
        ...totals,
        noShowRate: pct(totals.noShow, totals.completed + totals.noShow),
        cancellationRate: pct(totals.cancelled, totals.booked + totals.cancelled),
      },
      perDay,
    };
  }

  async instructorsReport({ from, to }: Range) {
    const actor = this.auth.requireUser();
    const { timezone } = await this.school(actor.schoolId);
    const start = zonedToUtc(from, 0, timezone);
    const end = zonedToUtc(addDays(to, 1), 0, timezone);
    const [instructors, bookings] = await Promise.all([
      this.prisma.instructor.findMany({
        where: { schoolId: actor.schoolId },
        select: { id: true, isActive: true, user: { select: { firstName: true, lastName: true } } },
      }),
      this.prisma.booking.findMany({
        where: { schoolId: actor.schoolId, startAt: { gte: start, lt: end } },
        select: { instructorId: true, status: true, actualMinutes: true, endAt: true, feedbackRatings: true, learnerId: true },
      }),
    ]);
    const now = new Date();
    const rows = instructors.map((i) => {
      const mine = bookings.filter((b) => b.instructorId === i.id);
      const ratings = mine.flatMap((b) =>
        b.feedbackRatings && typeof b.feedbackRatings === 'object'
          ? Object.values(b.feedbackRatings as Record<string, number>).filter((v) => typeof v === 'number')
          : [],
      );
      const completed = mine.filter((b) => b.status === 'COMPLETED').length;
      const noShow = mine.filter((b) => b.status === 'NO_SHOW').length;
      return {
        instructorId: i.id,
        name: `${i.user.firstName} ${i.user.lastName}`,
        isActive: i.isActive,
        completed,
        noShow,
        cancelled: mine.filter((b) => b.status === 'CANCELLED').length,
        upcoming: mine.filter((b) => b.status === 'CONFIRMED' && b.endAt > now).length,
        notRecorded: mine.filter((b) => b.status === 'CONFIRMED' && b.endAt <= now).length,
        minutes: mine.reduce((s, b) => s + (b.actualMinutes ?? 0), 0),
        learners: new Set(mine.filter((b) => b.status !== 'CANCELLED').map((b) => b.learnerId)).size,
        averageRating: ratings.length ? Math.round((ratings.reduce((s, v) => s + v, 0) / ratings.length) * 10) / 10 : null,
        feedbackGiven: mine.filter((b) => b.feedbackRatings).length,
      };
    });
    return { from, to, instructors: rows.sort((a, b) => b.minutes - a.minutes) };
  }

  async vehiclesReport({ from, to }: Range) {
    const actor = this.auth.requireUser();
    const { timezone } = await this.school(actor.schoolId);
    const start = zonedToUtc(from, 0, timezone);
    const end = zonedToUtc(addDays(to, 1), 0, timezone);
    const vehicles = await this.prisma.vehicle.findMany({
      where: { schoolId: actor.schoolId },
      select: {
        id: true,
        registrationNo: true,
        make: true,
        model: true,
        status: true,
        insuranceExpiry: true,
        revenueLicenceExpiry: true,
        emissionTestExpiry: true,
        vehicleClass: { select: { code: true } },
        bookings: {
          where: { startAt: { gte: start, lt: end }, status: 'COMPLETED' },
          select: { actualMinutes: true },
        },
        maintenance: {
          where: { performedOn: { gte: new Date(from), lte: new Date(to) } },
          select: { costCents: true },
        },
      },
      orderBy: { registrationNo: 'asc' },
    });
    return {
      from,
      to,
      vehicles: vehicles.map((v) => {
        const expiries = [
          ['Insurance', v.insuranceExpiry],
          ['Revenue licence', v.revenueLicenceExpiry],
          ['Emission test', v.emissionTestExpiry],
        ].filter((e): e is [string, Date] => !!e[1]);
        const next = expiries.sort((a, b) => a[1].getTime() - b[1].getTime())[0];
        return {
          vehicleId: v.id,
          registrationNo: v.registrationNo,
          name: `${v.make} ${v.model}`,
          vehicleClass: v.vehicleClass.code,
          status: v.status,
          lessons: v.bookings.length,
          minutes: v.bookings.reduce((s, b) => s + (b.actualMinutes ?? 0), 0),
          maintenanceCount: v.maintenance.length,
          maintenanceCostCents: v.maintenance.reduce((s, m) => s + (m.costCents ?? 0), 0),
          nextExpiry: next ? { kind: next[0], date: dateOnly(next[1]) } : null,
        };
      }),
    };
  }

  async financeReport({ from, to }: Range) {
    const actor = this.auth.requireUser();
    const [payments, adjustments, charges, outstanding] = await Promise.all([
      this.prisma.$queryRaw<{ day: Date; method: string; total: bigint; count: bigint }[]>`
        SELECT paid_on AS day, method::text AS method, SUM(amount_cents) AS total, COUNT(*) AS count
        FROM payments WHERE school_id = ${actor.schoolId}::uuid
          AND paid_on BETWEEN ${new Date(from)}::date AND ${new Date(to)}::date
        GROUP BY 1, 2`,
      this.prisma.$queryRaw<{ day: Date; type: string; total: bigint }[]>`
        SELECT a.adjusted_on AS day, a.type::text AS type, SUM(a.amount_cents) AS total
        FROM payment_adjustments a JOIN payments p ON p.id = a.payment_id
        WHERE p.school_id = ${actor.schoolId}::uuid
          AND a.adjusted_on BETWEEN ${new Date(from)}::date AND ${new Date(to)}::date
        GROUP BY 1, 2`,
      this.prisma.charge.aggregate({
        where: { schoolId: actor.schoolId, voidedAt: null, chargedOn: { gte: new Date(from), lte: new Date(to) } },
        _sum: { amountCents: true },
        _count: true,
      }),
      this.outstanding(actor.schoolId),
    ]);
    const byDay = new Map<string, { date: string; cashCents: number; bankCents: number; receipts: number; refundedCents: number; voidedCents: number; netCents: number }>();
    for (const d of days(from, to)) {
      byDay.set(d, { date: d, cashCents: 0, bankCents: 0, receipts: 0, refundedCents: 0, voidedCents: 0, netCents: 0 });
    }
    for (const p of payments) {
      const row = byDay.get(dateOnly(p.day));
      if (!row) continue;
      if (p.method === 'CASH') row.cashCents += n(p.total);
      else row.bankCents += n(p.total);
      row.receipts += n(p.count);
    }
    for (const a of adjustments) {
      const row = byDay.get(dateOnly(a.day));
      if (!row) continue;
      if (a.type === 'REFUND') row.refundedCents += n(a.total);
      else row.voidedCents += n(a.total);
    }
    const perDay = [...byDay.values()].map((r) => ({ ...r, netCents: r.cashCents + r.bankCents - r.refundedCents - r.voidedCents }));
    const sum = (k: 'cashCents' | 'bankCents' | 'receipts' | 'refundedCents' | 'voidedCents' | 'netCents') =>
      perDay.reduce((s, r) => s + r[k], 0);
    return {
      from,
      to,
      totals: {
        cashCents: sum('cashCents'),
        bankCents: sum('bankCents'),
        receipts: sum('receipts'),
        refundedCents: sum('refundedCents'),
        voidedCents: sum('voidedCents'),
        netCents: sum('netCents'),
        chargedCents: charges._sum.amountCents ?? 0,
        charges: charges._count,
      },
      outstanding,
      perDay,
    };
  }

  async examsReport({ from, to }: Range) {
    const actor = this.auth.requireUser();
    const exams = await this.prisma.exam.findMany({
      where: { schoolId: actor.schoolId, examDate: { gte: new Date(from), lte: new Date(to) } },
      select: { type: true, result: true, attemptNo: true, learnerId: true },
    });
    const types = ['WRITTEN', 'PRACTICAL', 'MOCK'] as const;
    return {
      from,
      to,
      byType: types.map((type) => {
        const mine = exams.filter((e) => e.type === type);
        const sat = mine.filter((e) => e.result === 'PASSED' || e.result === 'FAILED');
        const passed = mine.filter((e) => e.result === 'PASSED').length;
        const first = sat.filter((e) => e.attemptNo === 1);
        return {
          type,
          scheduled: mine.filter((e) => e.result === 'SCHEDULED').length,
          sat: sat.length,
          passed,
          failed: mine.filter((e) => e.result === 'FAILED').length,
          absent: mine.filter((e) => e.result === 'ABSENT').length,
          passRate: pct(passed, sat.length),
          firstAttemptPassRate: pct(first.filter((e) => e.result === 'PASSED').length, first.length),
          learners: new Set(mine.map((e) => e.learnerId)).size,
          repeats: mine.filter((e) => e.attemptNo > 1).length,
        };
      }),
    };
  }

  async learningReport() {
    const actor = this.auth.requireUser();
    const courses = await this.learning(actor.schoolId);
    return {
      courses: courses.map(({ startedIds: _s, ...c }) => c),
    };
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────

  /** Per published course: who can watch, who started, who finished. */
  private async learning(schoolId: string) {
    const courses = await this.prisma.course.findMany({
      where: { schoolId, status: 'PUBLISHED' },
      select: {
        id: true,
        title: true,
        audience: true,
        vehicleClasses: { select: { vehicleClassId: true } },
        lessons: {
          select: { id: true, isRequired: true, progress: { select: { learnerId: true, completedAt: true } } },
        },
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    const learners = await this.prisma.learner.findMany({
      where: { schoolId, deletedAt: null, status: { in: STUDY_STATUSES }, userId: { not: null } },
      select: { id: true, vehicleClasses: { select: { vehicleClassId: true } } },
    });
    return courses.map((c) => {
      const classIds = new Set(c.vehicleClasses.map((v) => v.vehicleClassId));
      const eligible = learners.filter(
        (l) => c.audience === 'ALL' || l.vehicleClasses.some((v) => classIds.has(v.vehicleClassId)),
      );
      const eligibleIds = new Set(eligible.map((l) => l.id));
      const counted = countedLessons(c.lessons);
      const startedIds = [...new Set(c.lessons.flatMap((l) => l.progress.map((p) => p.learnerId)))].filter((id) =>
        eligibleIds.has(id),
      );
      const doneCount = new Map<string, number>();
      for (const l of counted) {
        for (const p of l.progress) if (p.completedAt) doneCount.set(p.learnerId, (doneCount.get(p.learnerId) ?? 0) + 1);
      }
      const finished = eligible.filter((l) => counted.length > 0 && doneCount.get(l.id) === counted.length).length;
      const averagePercent = eligible.length
        ? Math.round(
            eligible.reduce((s, l) => s + (counted.length ? (doneCount.get(l.id) ?? 0) / counted.length : 0), 0) /
              eligible.length *
              100,
          )
        : null;
      return {
        courseId: c.id,
        title: c.title,
        videos: c.lessons.length,
        eligible: eligible.length,
        started: startedIds.length,
        finished,
        notStarted: eligible.length - startedIds.length,
        averagePercent,
        startedIds,
      };
    });
  }

  private async outstanding(schoolId: string) {
    const rows = await this.prisma.$queryRaw<{ owed: bigint; owing: bigint }[]>`
      WITH c AS (
        SELECT learner_id, SUM(amount_cents) AS total FROM charges
        WHERE school_id = ${schoolId}::uuid AND voided_at IS NULL GROUP BY learner_id
      ), p AS (
        SELECT learner_id, SUM(amount_cents) AS total FROM payments WHERE school_id = ${schoolId}::uuid GROUP BY learner_id
      ), a AS (
        SELECT pay.learner_id, SUM(adj.amount_cents) AS total
        FROM payment_adjustments adj JOIN payments pay ON pay.id = adj.payment_id
        WHERE pay.school_id = ${schoolId}::uuid GROUP BY pay.learner_id
      ), b AS (
        SELECT c.total - COALESCE(p.total, 0) + COALESCE(a.total, 0) AS balance
        FROM c LEFT JOIN p ON p.learner_id = c.learner_id LEFT JOIN a ON a.learner_id = c.learner_id
      )
      SELECT COALESCE(SUM(balance) FILTER (WHERE balance > 0), 0) AS owed, COUNT(*) FILTER (WHERE balance > 0) AS owing FROM b`;
    return { outstandingCents: n(rows[0]?.owed), learnersOwing: n(rows[0]?.owing) };
  }

  private school(id: string) {
    return this.prisma.school.findUniqueOrThrow({ where: { id }, select: { timezone: true } });
  }
}
