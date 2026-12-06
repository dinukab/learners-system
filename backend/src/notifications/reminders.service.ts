import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { addDays } from '../scheduling/zoned-time';
import { todayIn } from '../finance/money';
import type { Env } from '../config/env';
import { NotificationsService } from './notifications.service';
import { formatDay, formatLkr, formatWhen, isoWeek } from './format';

const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

interface SchoolRow {
  id: string;
  timezone: string;
  lessonReminderHours: number;
  examReminderDays: number;
  expiryAlertDays: number;
  balanceReminders: boolean;
}

export interface ReminderRun {
  lessons: number;
  exams: number;
  expiries: number;
  balances: number;
}

/**
 * Time-based reminders. Every notification carries a dedupe key, so running
 * this often, or on several instances at once, never sends one twice.
 */
@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Interval(15 * 60_000)
  async tick() {
    if (!this.config.get('JOBS_ENABLED', { infer: true }) || this.running) return;
    this.running = true;
    try {
      const run = await this.runAll();
      if (run.lessons + run.exams + run.expiries + run.balances > 0) this.logger.log(`Reminders sent: ${JSON.stringify(run)}`);
    } catch (error) {
      this.logger.error('Reminder run failed', error instanceof Error ? error.stack : error);
    } finally {
      this.running = false;
    }
  }

  async runAll(now = new Date(), schoolId?: string): Promise<ReminderRun> {
    const schools = await this.prisma.school.findMany({
      where: schoolId ? { id: schoolId } : {},
      select: {
        id: true,
        timezone: true,
        lessonReminderHours: true,
        examReminderDays: true,
        expiryAlertDays: true,
        balanceReminders: true,
      },
    });
    const total: ReminderRun = { lessons: 0, exams: 0, expiries: 0, balances: 0 };
    for (const school of schools) {
      total.lessons += await this.lessonReminders(school, now);
      total.exams += await this.examReminders(school, now);
      total.expiries += await this.expiryAlerts(school, now);
      total.balances += await this.balanceReminders(school, now);
    }
    return total;
  }

  /** "Driving lesson tomorrow at 9:00 am" to the learner. */
  private async lessonReminders(school: SchoolRow, now: Date): Promise<number> {
    if (school.lessonReminderHours <= 0) return 0;
    const bookings = await this.prisma.booking.findMany({
      where: {
        schoolId: school.id,
        status: 'CONFIRMED',
        startAt: { gt: now, lte: new Date(now.getTime() + school.lessonReminderHours * 3_600_000) },
        learner: { userId: { not: null } },
      },
      select: {
        id: true,
        startAt: true,
        location: true,
        learner: { select: { userId: true } },
        instructor: { select: { user: { select: { firstName: true, lastName: true } } } },
      },
    });
    let sent = 0;
    for (const b of bookings) {
      const who = b.instructor.user;
      sent += await this.notifications.notify({
        schoolId: school.id,
        userIds: [b.learner.userId],
        type: 'reminder.lesson',
        title: 'Driving lesson reminder',
        body: `Your driving lesson is on ${formatWhen(b.startAt, school.timezone)} with ${who.firstName} ${who.lastName}${
          b.location ? ` at ${b.location}` : ''
        }.`,
        link: '/portal/schedule',
        email: true,
        // Rescheduling gives a new start time, so a new reminder.
        dedupeKey: `lesson-reminder:${b.id}:${b.startAt.toISOString()}`,
      });
    }
    return sent;
  }

  /** "Your written exam is on Sat 28 Nov" to the learner. */
  private async examReminders(school: SchoolRow, now: Date): Promise<number> {
    if (school.examReminderDays <= 0) return 0;
    const today = todayIn(school.timezone, now);
    const exams = await this.prisma.exam.findMany({
      where: {
        schoolId: school.id,
        result: 'SCHEDULED',
        examDate: { gte: new Date(today), lte: new Date(addDays(today, school.examReminderDays)) },
        learner: { userId: { not: null } },
      },
      select: {
        id: true,
        type: true,
        examDate: true,
        startMinute: true,
        venue: true,
        vehicleClass: { select: { code: true } },
        learner: { select: { userId: true } },
      },
    });
    const names = { WRITTEN: 'written exam', PRACTICAL: 'trial (driving test)', MOCK: 'mock test' } as const;
    let sent = 0;
    for (const e of exams) {
      const day = dateOnly(e.examDate);
      const time =
        e.startMinute != null
          ? ` at ${String(Math.floor(e.startMinute / 60)).padStart(2, '0')}:${String(e.startMinute % 60).padStart(2, '0')}`
          : '';
      sent += await this.notifications.notify({
        schoolId: school.id,
        userIds: [e.learner.userId],
        type: 'reminder.exam',
        title: 'Exam reminder',
        body: `Your ${names[e.type]}${e.vehicleClass ? ` (class ${e.vehicleClass.code})` : ''} is on ${formatDay(day)}${time}${
          e.venue ? ` at ${e.venue}` : ''
        }. Good luck!`,
        link: '/portal/exams',
        email: true,
        dedupeKey: `exam-reminder:${e.id}:${day}`,
      });
    }
    return sent;
  }

  /** Vehicle documents, maintenance and instructor licences running out: to the staff who manage them. */
  private async expiryAlerts(school: SchoolRow, now: Date): Promise<number> {
    if (school.expiryAlertDays <= 0) return 0;
    const today = todayIn(school.timezone, now);
    const limit = new Date(addDays(today, school.expiryAlertDays));
    const due = (d: Date | null): d is Date => !!d && d <= limit;
    const when = (d: Date) => (dateOnly(d) < today ? `expired on ${formatDay(dateOnly(d))}` : `expires on ${formatDay(dateOnly(d))}`);
    let sent = 0;

    const [vehicleStaff, instructorStaff] = await Promise.all([
      this.notifications.staffWith(school.id, 'vehicle.manage'),
      this.notifications.staffWith(school.id, 'instructor.manage'),
    ]);

    const vehicles = await this.prisma.vehicle.findMany({
      where: {
        schoolId: school.id,
        deletedAt: null,
        status: { not: 'RETIRED' },
        OR: [
          { insuranceExpiry: { lte: limit } },
          { revenueLicenceExpiry: { lte: limit } },
          { emissionTestExpiry: { lte: limit } },
          { maintenance: { some: { nextDueOn: { lte: limit } } } },
        ],
      },
      select: {
        id: true,
        registrationNo: true,
        insuranceExpiry: true,
        revenueLicenceExpiry: true,
        emissionTestExpiry: true,
        maintenance: { orderBy: { performedOn: 'desc' }, take: 1, select: { id: true, type: true, nextDueOn: true } },
      },
    });
    for (const v of vehicles) {
      const docs: [string, Date | null][] = [
        ['Insurance', v.insuranceExpiry],
        ['Revenue licence', v.revenueLicenceExpiry],
        ['Emission test', v.emissionTestExpiry],
      ];
      for (const [label, date] of docs) {
        if (!due(date)) continue;
        sent += await this.notifications.notify({
          schoolId: school.id,
          userIds: vehicleStaff,
          type: 'alert.vehicle_expiry',
          title: `${v.registrationNo}: ${label.toLowerCase()} ${dateOnly(date) < today ? 'expired' : 'expiring'}`,
          body: `${label} for ${v.registrationNo} ${when(date)}.`,
          link: `/dashboard/vehicles/${v.id}`,
          email: true,
          dedupeKey: `vehicle-expiry:${v.id}:${label}:${dateOnly(date)}`,
        });
      }
      // Only the latest service record says when the next one is due.
      const last = v.maintenance[0];
      if (last && due(last.nextDueOn)) {
        sent += await this.notifications.notify({
          schoolId: school.id,
          userIds: vehicleStaff,
          type: 'alert.maintenance_due',
          title: `${v.registrationNo}: maintenance due`,
          body: `${last.type} for ${v.registrationNo} is due on ${formatDay(dateOnly(last.nextDueOn))}.`,
          link: `/dashboard/vehicles/${v.id}`,
          email: true,
          dedupeKey: `maintenance-due:${last.id}:${dateOnly(last.nextDueOn)}`,
        });
      }
    }

    const instructors = await this.prisma.instructor.findMany({
      where: {
        schoolId: school.id,
        isActive: true,
        deletedAt: null,
        OR: [{ licenceExpiry: { lte: limit } }, { instructorLicenceExpiry: { lte: limit } }],
      },
      select: {
        id: true,
        userId: true,
        licenceExpiry: true,
        instructorLicenceExpiry: true,
        user: { select: { firstName: true, lastName: true } },
      },
    });
    for (const i of instructors) {
      const licences: [string, Date | null][] = [
        ['Driving licence', i.licenceExpiry],
        ['Instructor licence', i.instructorLicenceExpiry],
      ];
      for (const [label, date] of licences) {
        if (!due(date)) continue;
        const name = `${i.user.firstName} ${i.user.lastName}`;
        sent += await this.notifications.notify({
          schoolId: school.id,
          userIds: [...instructorStaff, i.userId],
          type: 'alert.licence_expiry',
          title: `${name}: ${label.toLowerCase()} ${dateOnly(date) < today ? 'expired' : 'expiring'}`,
          body: `${name}’s ${label.toLowerCase()} ${when(date)}.`,
          link: `/dashboard/instructors/${i.id}`,
          email: true,
          dedupeKey: `licence-expiry:${i.id}:${label}:${dateOnly(date)}`,
        });
      }
    }
    return sent;
  }

  /** Weekly, if the school turned it on: learners with a fee past its due date and money still owed. */
  private async balanceReminders(school: SchoolRow, now: Date): Promise<number> {
    if (!school.balanceReminders) return 0;
    const today = todayIn(school.timezone, now);
    const rows = await this.prisma.$queryRaw<{ learner_id: string; user_id: string; balance: bigint }[]>`
      WITH c AS (
        SELECT learner_id, SUM(amount_cents) AS total, bool_or(due_on <= ${new Date(today)}::date) AS overdue
        FROM charges WHERE school_id = ${school.id}::uuid AND voided_at IS NULL GROUP BY learner_id
      ), p AS (
        SELECT learner_id, SUM(amount_cents) AS total FROM payments WHERE school_id = ${school.id}::uuid GROUP BY learner_id
      ), a AS (
        SELECT pay.learner_id, SUM(adj.amount_cents) AS total
        FROM payment_adjustments adj JOIN payments pay ON pay.id = adj.payment_id
        WHERE pay.school_id = ${school.id}::uuid GROUP BY pay.learner_id
      )
      SELECT l.id AS learner_id, l.user_id,
             c.total - COALESCE(p.total, 0) + COALESCE(a.total, 0) AS balance
      FROM learners l
      JOIN c ON c.learner_id = l.id AND c.overdue
      LEFT JOIN p ON p.learner_id = l.id
      LEFT JOIN a ON a.learner_id = l.id
      WHERE l.school_id = ${school.id}::uuid AND l.user_id IS NOT NULL AND l.status <> 'WITHDRAWN' AND l.deleted_at IS NULL
        AND c.total - COALESCE(p.total, 0) + COALESCE(a.total, 0) > 0`;
    const week = isoWeek(today);
    let sent = 0;
    for (const r of rows) {
      sent += await this.notifications.notify({
        schoolId: school.id,
        userIds: [r.user_id],
        type: 'reminder.balance',
        title: 'Payment reminder',
        body: `You have ${formatLkr(Number(r.balance))} still to pay. Please pay at the office or by bank deposit.`,
        link: '/portal/payments',
        email: true,
        dedupeKey: `balance-reminder:${r.learner_id}:${week}`,
      });
    }
    return sent;
  }
}
