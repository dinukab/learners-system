import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { formatWhen } from '../notifications/format';
import type { AuthUser } from '../auth/auth-user';
import type { BookingStatus, Prisma } from '../generated/prisma/client';
import type {
  AttendanceInput,
  AvailabilityQuery,
  CreateBooking,
  FeedbackInput,
  ListBookings,
  RescheduleBooking,
} from './scheduling.schemas';
import { addDays, formatMinute, utcToZoned, weekdayOf, zonedToUtc } from './zoned-time';

type Tx = Prisma.TransactionClient;

const bookingInclude = {
  learner: {
    select: { id: true, registrationNo: true, nameWithInitials: true, fullName: true, mobile: true, telephone: true },
  },
  instructor: { select: { id: true, userId: true, user: { select: { firstName: true, lastName: true } } } },
  vehicle: { select: { id: true, registrationNo: true, make: true, model: true, transmission: true } },
  vehicleClass: { select: { code: true, name: true } },
} satisfies Prisma.BookingInclude;

type BookingRow = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

/** Statuses that hold a time slot. */
const ACTIVE: BookingStatus[] = ['REQUESTED', 'CONFIRMED', 'COMPLETED', 'NO_SHOW'];
/** Statuses that can still be moved or cancelled. */
const OPEN: BookingStatus[] = ['REQUESTED', 'CONFIRMED'];
/** Learner statuses that can be booked. */
const BOOKABLE_LEARNER = ['LEAD', 'REGISTERED', 'ACTIVE'];
/** A lesson may be booked up to this long in the past (clock drift, typing). */
const PAST_GRACE_MS = 5 * 60 * 1000;

interface Slot {
  startAt: Date;
  endAt: Date;
}

interface BookableInput {
  schoolId: string;
  learnerId: string;
  vehicleClassCode: string;
  instructorId: string;
  vehicleId: string | null;
  startAt: Date;
  endAt: Date;
  excludeBookingId?: string;
}

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auth: AuthenticationContext,
    private readonly notifications: NotificationsService,
  ) {}

  // ── Reads ──────────────────────────────────────────────────────────────────

  async list(query: ListBookings) {
    const actor = this.auth.requireUser();
    let instructorId = query.instructorId;
    // Without booking.read (attendance only), a user sees just their own lessons.
    if (!actor.isSuperAdmin && !actor.permissions.includes('booking.read')) instructorId = 'me';
    if (instructorId === 'me') {
      const mine = await this.prisma.instructor.findUnique({ where: { userId: actor.id }, select: { id: true } });
      if (!mine) return [];
      instructorId = mine.id;
    }
    const rows = await this.prisma.booking.findMany({
      where: {
        schoolId: actor.schoolId,
        startAt: { lt: new Date(query.to) },
        endAt: { gt: new Date(query.from) },
        ...(instructorId ? { instructorId } : {}),
        ...(query.vehicleId ? { vehicleId: query.vehicleId } : {}),
        ...(query.learnerId ? { learnerId: query.learnerId } : {}),
        ...(query.status ? { status: query.status } : {}),
      },
      include: bookingInclude,
      orderBy: { startAt: 'asc' },
      take: 2000,
    });
    return rows.map(toBookingDto);
  }

  async get(id: string) {
    const actor = this.auth.requireUser();
    const row = await this.findInSchool(id);
    if (!actor.isSuperAdmin && !actor.permissions.includes('booking.read')) {
      const mine = await this.prisma.instructor.findUnique({ where: { userId: actor.id }, select: { id: true } });
      if (row.instructorId !== mine?.id) throw new NotFoundException('Lesson not found');
    }
    return toBookingDto(row);
  }

  /** A learner's lessons, newest first (staff view). */
  async forLearner(learnerId: string) {
    const actor = this.auth.requireUser();
    const learner = await this.prisma.learner.findFirst({
      where: { id: learnerId, schoolId: actor.schoolId, deletedAt: null },
      select: { id: true },
    });
    if (!learner) throw new NotFoundException('Learner not found');
    return this.learnerBookings(learnerId);
  }

  /** The signed-in learner's own lessons (portal). */
  async mine() {
    const actor = this.auth.requireUser();
    const learner = await this.prisma.learner.findFirst({
      where: { userId: actor.id, schoolId: actor.schoolId, deletedAt: null },
      select: { id: true },
    });
    if (!learner) throw new NotFoundException('No learner record is linked to your account');
    return this.learnerBookings(learner.id);
  }

  private async learnerBookings(learnerId: string) {
    const rows = await this.prisma.booking.findMany({
      where: { learnerId },
      include: bookingInclude,
      orderBy: { startAt: 'desc' },
      take: 200,
    });
    const bookings = rows.map(toBookingDto);
    const completedMinutes = rows
      .filter((b) => b.status === 'COMPLETED')
      .reduce((sum, b) => sum + (b.actualMinutes ?? minutesBetween(b.startAt, b.endAt)), 0);
    return {
      bookings,
      summary: {
        completedLessons: rows.filter((b) => b.status === 'COMPLETED').length,
        completedMinutes,
        upcomingLessons: rows.filter((b) => OPEN.includes(b.status) && b.startAt > new Date()).length,
        missedLessons: rows.filter((b) => b.status === 'NO_SHOW').length,
      },
    };
  }

  /**
   * Free times on a date for a vehicle class: each slot lists the instructors
   * and vehicles that are free for the whole lesson.
   */
  async availability(query: AvailabilityQuery) {
    const actor = this.auth.requireUser();
    const school = await this.school(actor.schoolId);
    const duration = query.durationMinutes ?? school.lessonMinutes;
    const vehicleClass = await this.resolveClass(query.vehicleClass);
    const weekday = weekdayOf(query.date);
    const dayStart = zonedToUtc(query.date, 0, school.timezone);
    const dayEnd = zonedToUtc(addDays(query.date, 1), 0, school.timezone);

    const [instructors, vehicles] = await Promise.all([
      this.prisma.instructor.findMany({
        where: {
          schoolId: actor.schoolId,
          isActive: true,
          vehicleClasses: { some: { vehicleClassId: vehicleClass.id } },
        },
        include: {
          user: { select: { firstName: true, lastName: true } },
          workingHours: { where: { weekday } },
          leave: { where: { startAt: { lt: dayEnd }, endAt: { gt: dayStart } } },
        },
        orderBy: { user: { firstName: 'asc' } },
      }),
      this.prisma.vehicle.findMany({
        where: { schoolId: actor.schoolId, status: 'AVAILABLE', vehicleClassId: vehicleClass.id },
        orderBy: { registrationNo: 'asc' },
      }),
    ]);

    const busy = await this.prisma.booking.findMany({
      where: {
        schoolId: actor.schoolId,
        status: { in: ACTIVE },
        startAt: { lt: dayEnd },
        endAt: { gt: dayStart },
        ...(query.excludeBookingId ? { id: { not: query.excludeBookingId } } : {}),
        OR: [
          { instructorId: { in: instructors.map((i) => i.id) } },
          { vehicleId: { in: vehicles.map((v) => v.id) } },
          ...(query.learnerId ? [{ learnerId: query.learnerId }] : []),
        ],
      },
      select: { instructorId: true, vehicleId: true, learnerId: true, startAt: true, endAt: true },
    });

    const closed = !school.openDays.includes(weekday);
    const slots: {
      startAt: Date;
      endAt: Date;
      time: string;
      instructorIds: string[];
      vehicleIds: string[];
    }[] = [];
    const now = Date.now();

    if (!closed) {
      const step = Math.min(school.lessonMinutes, 30);
      for (let m = school.openMinute; m + duration <= school.closeMinute; m += step) {
        const slot = {
          startAt: zonedToUtc(query.date, m, school.timezone),
          endAt: zonedToUtc(query.date, m + duration, school.timezone),
        };
        if (slot.startAt.getTime() < now - PAST_GRACE_MS) continue;
        if (query.learnerId && busy.some((b) => b.learnerId === query.learnerId && overlaps(b, slot))) continue;

        const freeInstructors = instructors.filter(
          (i) =>
            i.workingHours.some((h) => h.startMinute <= m && m + duration <= h.endMinute) &&
            !i.leave.some((l) => overlaps(l, slot)) &&
            !busy.some((b) => b.instructorId === i.id && overlaps(b, slot)),
        );
        if (freeInstructors.length === 0) continue;
        const freeVehicles = vehicles.filter(
          (v) => !busy.some((b) => b.vehicleId === v.id && overlaps(b, slot)),
        );
        slots.push({
          ...slot,
          time: formatMinute(m),
          instructorIds: freeInstructors.map((i) => i.id),
          vehicleIds: freeVehicles.map((v) => v.id),
        });
      }
    }

    return {
      date: query.date,
      durationMinutes: duration,
      closed,
      instructors: instructors.map((i) => ({
        id: i.id,
        firstName: i.user.firstName,
        lastName: i.user.lastName,
        onLeave: i.leave.length > 0,
        working: i.workingHours.length > 0,
      })),
      vehicles: vehicles.map((v) => ({
        id: v.id,
        registrationNo: v.registrationNo,
        make: v.make,
        model: v.model,
        transmission: v.transmission,
      })),
      slots,
    };
  }

  // ── Writes ─────────────────────────────────────────────────────────────────

  async create(input: CreateBooking) {
    const actor = this.auth.requireUser();
    const school = await this.school(actor.schoolId);
    const startAt = new Date(input.startAt);
    const endAt = new Date(startAt.getTime() + (input.durationMinutes ?? school.lessonMinutes) * 60_000);

    const id = await this.withOverlapGuard(() =>
      this.prisma.$transaction(async (tx) => {
        const checked = await this.assertBookable(tx, school, {
          schoolId: actor.schoolId,
          learnerId: input.learnerId,
          vehicleClassCode: input.vehicleClass,
          instructorId: input.instructorId,
          vehicleId: input.vehicleId ?? null,
          startAt,
          endAt,
        });
        const booking = await tx.booking.create({
          data: {
            schoolId: actor.schoolId,
            learnerId: input.learnerId,
            instructorId: input.instructorId,
            vehicleId: input.vehicleId ?? null,
            vehicleClassId: checked.vehicleClassId,
            startAt,
            endAt,
            status: 'CONFIRMED',
            location: input.location || null,
            notes: input.notes || null,
            createdById: actor.id,
          },
        });
        await this.audit.record(
          {
            action: 'booking.created',
            entityType: 'booking',
            entityId: booking.id,
            after: {
              learnerId: input.learnerId,
              instructorId: input.instructorId,
              vehicleId: input.vehicleId ?? null,
              vehicleClass: input.vehicleClass,
              startAt,
              endAt,
            },
          },
          tx,
        );
        // The first lesson moves a registered learner to "in training".
        if (checked.learnerStatus !== 'ACTIVE') {
          await tx.learner.update({ where: { id: input.learnerId }, data: { status: 'ACTIVE' } });
          await this.audit.record(
            {
              action: 'learner.status_changed',
              entityType: 'learner',
              entityId: input.learnerId,
              before: { status: checked.learnerStatus },
              after: { status: 'ACTIVE', reason: 'First lesson booked' },
            },
            tx,
          );
        }
        await this.audit.record(
          {
            action: 'learner.lesson_booked',
            entityType: 'learner',
            entityId: input.learnerId,
            after: { bookingId: booking.id, startAt, vehicleClass: input.vehicleClass },
          },
          tx,
        );
        return booking.id;
      }),
    );
    await this.notifyChange(id, 'booked');
    return this.get(id);
  }

  /** Moves a lesson (same booking, new time/instructor/vehicle); the reason is kept in the history. */
  async reschedule(id: string, input: RescheduleBooking) {
    const actor = this.auth.requireUser();
    const current = await this.findInSchool(id);
    if (!OPEN.includes(current.status)) {
      throw new BadRequestException('Only upcoming lessons can be rescheduled');
    }
    const school = await this.school(actor.schoolId);
    const startAt = new Date(input.startAt);
    const minutes = input.durationMinutes ?? minutesBetween(current.startAt, current.endAt);
    const endAt = new Date(startAt.getTime() + minutes * 60_000);
    const instructorId = input.instructorId ?? current.instructorId;
    const vehicleId = input.vehicleId === undefined ? current.vehicleId : input.vehicleId;

    await this.withOverlapGuard(() =>
      this.prisma.$transaction(async (tx) => {
        await this.assertBookable(tx, school, {
          schoolId: actor.schoolId,
          learnerId: current.learnerId,
          vehicleClassCode: current.vehicleClass.code,
          instructorId,
          vehicleId,
          startAt,
          endAt,
          excludeBookingId: id,
        });
        const { count } = await tx.booking.updateMany({
          where: { id, status: current.status, updatedAt: current.updatedAt },
          data: { startAt, endAt, instructorId, vehicleId, rescheduleCount: { increment: 1 } },
        });
        if (count !== 1) throw new ConflictException('The lesson was changed by someone else. Reload and try again.');
        await this.audit.record(
          {
            action: 'booking.rescheduled',
            entityType: 'booking',
            entityId: id,
            before: {
              startAt: current.startAt,
              endAt: current.endAt,
              instructorId: current.instructorId,
              vehicleId: current.vehicleId,
            },
            after: { startAt, endAt, instructorId, vehicleId, reason: input.reason },
          },
          tx,
        );
      }),
    );
    await this.notifyChange(id, 'rescheduled', { previousStart: current.startAt, previousInstructorUserId: current.instructor.userId });
    return this.get(id);
  }

  async cancel(id: string, reason: string) {
    const current = await this.findInSchool(id);
    if (!OPEN.includes(current.status)) throw new BadRequestException('Only upcoming lessons can be cancelled');
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.booking.updateMany({
        where: { id, status: current.status },
        data: { status: 'CANCELLED', cancelReason: reason, cancelledAt: new Date() },
      });
      if (count !== 1) throw new ConflictException('The lesson was changed by someone else. Reload and try again.');
      await this.audit.record(
        {
          action: 'booking.cancelled',
          entityType: 'booking',
          entityId: id,
          before: { status: current.status },
          after: { status: 'CANCELLED', reason },
        },
        tx,
      );
    });
    await this.notifyChange(id, 'cancelled', { reason });
    return this.get(id);
  }

  /** Present/late → completed; absent → no-show. Can be corrected later. */
  async recordAttendance(id: string, input: AttendanceInput) {
    const actor = this.auth.requireUser();
    const current = await this.findInSchool(id);
    this.assertCanRecord(actor, current);
    if (!['CONFIRMED', 'COMPLETED', 'NO_SHOW'].includes(current.status)) {
      throw new BadRequestException('Attendance can only be recorded for booked lessons');
    }
    if (current.startAt.getTime() > Date.now() + 15 * 60_000) {
      throw new BadRequestException('Attendance can be recorded once the lesson has started');
    }
    const present = input.attendance !== 'ABSENT';
    const status: BookingStatus = present ? 'COMPLETED' : 'NO_SHOW';
    const actualMinutes = present ? (input.actualMinutes ?? minutesBetween(current.startAt, current.endAt)) : 0;

    await this.prisma.$transaction(async (tx) => {
      await tx.booking.update({
        where: { id },
        data: {
          status,
          attendance: input.attendance,
          actualMinutes,
          attendanceNotes: input.notes || null,
          attendanceRecordedAt: new Date(),
          attendanceRecordedById: actor.id,
        },
      });
      await this.audit.record(
        {
          action: current.attendance ? 'booking.attendance_corrected' : 'booking.attendance_recorded',
          entityType: 'booking',
          entityId: id,
          before: { status: current.status, attendance: current.attendance, actualMinutes: current.actualMinutes },
          after: { status, attendance: input.attendance, actualMinutes },
        },
        tx,
      );
    });
    return this.get(id);
  }

  async recordFeedback(id: string, input: FeedbackInput) {
    const actor = this.auth.requireUser();
    const current = await this.findInSchool(id);
    this.assertCanRecord(actor, current);
    if (current.status !== 'COMPLETED') {
      throw new BadRequestException('Record attendance first: feedback is for completed lessons');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.booking.update({
        where: { id },
        data: { feedbackRatings: input.ratings, feedbackNotes: input.notes || null, feedbackAt: new Date() },
      });
      await this.audit.record(
        { action: 'booking.feedback_recorded', entityType: 'booking', entityId: id, after: input },
        tx,
      );
    });
    const learnerUser = await this.prisma.learner.findUnique({ where: { id: current.learnerId }, select: { userId: true } });
    if (learnerUser?.userId) {
      await this.notifications.notify({
        schoolId: actor.schoolId,
        userIds: [learnerUser.userId],
        type: 'booking.feedback',
        title: 'Feedback on your lesson',
        body: `Your instructor left feedback on your lesson of ${formatWhen(current.startAt, (await this.school(actor.schoolId)).timezone)}.`,
        link: '/portal/schedule',
        dedupeKey: `lesson-feedback:${id}`,
      });
    }
    return this.get(id);
  }

  // ── Notifications ──────────────────────────────────────────────────────────

  /** Tells the learner (portal) and the instructor about a booking change, not the person who made it. */
  private async notifyChange(
    id: string,
    event: 'booked' | 'rescheduled' | 'cancelled',
    extra: { previousStart?: Date; previousInstructorUserId?: string; reason?: string } = {},
  ) {
    const actor = this.auth.requireUser();
    const b = await this.prisma.booking.findUniqueOrThrow({
      where: { id },
      select: {
        startAt: true,
        location: true,
        learner: { select: { userId: true, nameWithInitials: true } },
        instructor: { select: { userId: true, user: { select: { firstName: true, lastName: true } } } },
      },
    });
    const { timezone } = await this.school(actor.schoolId);
    const when = formatWhen(b.startAt, timezone);
    const before = extra.previousStart ? formatWhen(extra.previousStart, timezone) : '';
    const instructorName = `${b.instructor.user.firstName} ${b.instructor.user.lastName}`;
    const place = b.location ? ` at ${b.location}` : '';
    const learnerText = {
      booked: { title: 'Driving lesson booked', body: `Your driving lesson is on ${when} with ${instructorName}${place}.` },
      rescheduled: { title: 'Driving lesson moved', body: `Your driving lesson on ${before} has moved to ${when} with ${instructorName}${place}.` },
      cancelled: { title: 'Driving lesson cancelled', body: `Your driving lesson on ${when} was cancelled${extra.reason ? `: ${extra.reason}` : '.'}` },
    }[event];
    const staffText = {
      booked: { title: 'New lesson', body: `${b.learner.nameWithInitials}: ${when}${place}.` },
      rescheduled: { title: 'Lesson moved', body: `${b.learner.nameWithInitials}: ${before} → ${when}${place}.` },
      cancelled: { title: 'Lesson cancelled', body: `${b.learner.nameWithInitials} on ${when}${extra.reason ? `: ${extra.reason}` : '.'}` },
    }[event];

    await this.notifications.notify({
      schoolId: actor.schoolId,
      userIds: [b.learner.userId],
      type: `booking.${event}`,
      ...learnerText,
      link: '/portal/schedule',
      email: true,
    });
    const instructors = [b.instructor.userId, extra.previousInstructorUserId].filter((u) => u && u !== actor.id);
    await this.notifications.notify({
      schoolId: actor.schoolId,
      userIds: instructors,
      type: `booking.${event}`,
      ...staffText,
      link: '/dashboard/my-lessons',
      email: true,
    });
  }

  // ── Rules ──────────────────────────────────────────────────────────────────

  /**
   * Every rule a booking must meet, with a clear message for each. The
   * database's exclusion constraints back up the overlap checks under
   * concurrent requests.
   */
  private async assertBookable(tx: Tx, school: SchoolSettings, b: BookableInput) {
    const slot = { startAt: b.startAt, endAt: b.endAt };
    if (b.startAt.getTime() < Date.now() - PAST_GRACE_MS) {
      throw new BadRequestException('The lesson time is in the past');
    }

    // Opening hours (school time).
    const start = utcToZoned(b.startAt, school.timezone);
    const end = utcToZoned(b.endAt, school.timezone);
    const endMinute = end.date === start.date ? end.minuteOfDay : end.minuteOfDay + 1440;
    if (!school.openDays.includes(start.weekday)) {
      throw new BadRequestException('The school is closed on that day');
    }
    if (start.minuteOfDay < school.openMinute || endMinute > school.closeMinute) {
      throw new BadRequestException(
        `Lessons must be between ${formatMinute(school.openMinute)} and ${formatMinute(school.closeMinute)}`,
      );
    }

    // Learner.
    const learner = await tx.learner.findFirst({
      where: { id: b.learnerId, schoolId: b.schoolId, deletedAt: null },
      include: { vehicleClasses: { include: { vehicleClass: true } } },
    });
    if (!learner) throw new NotFoundException('Learner not found');
    if (!BOOKABLE_LEARNER.includes(learner.status)) {
      throw new BadRequestException(`This learner is ${learner.status.toLowerCase().replace('_', ' ')} and can’t be booked`);
    }
    const vehicleClass = learner.vehicleClasses.find((v) => v.vehicleClass.code === b.vehicleClassCode)?.vehicleClass;
    if (!vehicleClass) {
      throw new BadRequestException(`This learner hasn’t applied for class ${b.vehicleClassCode}`);
    }

    // Instructor.
    const instructor = await tx.instructor.findFirst({
      where: { id: b.instructorId, schoolId: b.schoolId },
      include: {
        user: { select: { firstName: true } },
        vehicleClasses: true,
        workingHours: { where: { weekday: start.weekday } },
        leave: { where: { startAt: { lt: b.endAt }, endAt: { gt: b.startAt } } },
      },
    });
    if (!instructor) throw new NotFoundException('Instructor not found');
    if (!instructor.isActive) throw new BadRequestException('This instructor is inactive');
    if (!instructor.vehicleClasses.some((v) => v.vehicleClassId === vehicleClass.id)) {
      throw new BadRequestException(`${instructor.user.firstName} doesn’t teach class ${vehicleClass.code}`);
    }
    if (!instructor.workingHours.some((h) => h.startMinute <= start.minuteOfDay && endMinute <= h.endMinute)) {
      throw new BadRequestException(`${instructor.user.firstName} isn’t working at that time`);
    }
    if (instructor.leave.length > 0) {
      throw new BadRequestException(`${instructor.user.firstName} is on leave at that time`);
    }

    // Vehicle.
    if (b.vehicleId) {
      const vehicle = await tx.vehicle.findFirst({ where: { id: b.vehicleId, schoolId: b.schoolId } });
      if (!vehicle) throw new NotFoundException('Vehicle not found');
      if (vehicle.status !== 'AVAILABLE') {
        throw new BadRequestException(`${vehicle.registrationNo} is ${vehicle.status.toLowerCase()} and can’t be booked`);
      }
      if (vehicle.vehicleClassId !== vehicleClass.id) {
        throw new BadRequestException(`${vehicle.registrationNo} is not a class ${vehicleClass.code} vehicle`);
      }
    }

    // Clashes (friendly messages; the exclusion constraints are the guarantee).
    const clashes = await tx.booking.findMany({
      where: {
        schoolId: b.schoolId,
        status: { in: ACTIVE },
        startAt: { lt: slot.endAt },
        endAt: { gt: slot.startAt },
        ...(b.excludeBookingId ? { id: { not: b.excludeBookingId } } : {}),
        OR: [
          { instructorId: b.instructorId },
          { learnerId: b.learnerId },
          ...(b.vehicleId ? [{ vehicleId: b.vehicleId }] : []),
        ],
      },
      select: { instructorId: true, learnerId: true, vehicleId: true },
    });
    if (clashes.some((c) => c.instructorId === b.instructorId)) {
      throw new ConflictException(`${instructor.user.firstName} already has a lesson at that time`);
    }
    if (clashes.some((c) => c.learnerId === b.learnerId)) {
      throw new ConflictException('This learner already has a lesson at that time');
    }
    if (b.vehicleId && clashes.some((c) => c.vehicleId === b.vehicleId)) {
      throw new ConflictException('That vehicle is already booked at that time');
    }
    return { vehicleClassId: vehicleClass.id, learnerStatus: learner.status };
  }

  /** Instructors record their own lessons; `attendance.record_any` records any. */
  private assertCanRecord(actor: AuthUser, booking: BookingRow) {
    if (actor.isSuperAdmin || actor.permissions.includes('attendance.record_any')) return;
    if (actor.permissions.includes('attendance.record') && booking.instructor.userId === actor.id) return;
    throw new ForbiddenException('You can only record your own lessons');
  }

  /** Turns an exclusion-constraint violation (two requests at once) into a 409. */
  private async withOverlapGuard<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (error) {
      const text = `${(error as Error)?.message ?? ''} ${JSON.stringify((error as { meta?: unknown })?.meta ?? {})}`;
      if (/no_overlap|23P01|exclusion constraint/i.test(text)) {
        throw new ConflictException('That time was just taken. Choose another time.');
      }
      throw error;
    }
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  private async findInSchool(id: string): Promise<BookingRow> {
    const actor = this.auth.requireUser();
    const row = await this.prisma.booking.findFirst({
      where: { id, schoolId: actor.schoolId },
      include: bookingInclude,
    });
    if (!row) throw new NotFoundException('Lesson not found');
    return row;
  }

  private school(schoolId: string): Promise<SchoolSettings> {
    return this.prisma.school.findUniqueOrThrow({
      where: { id: schoolId },
      select: { timezone: true, lessonMinutes: true, openMinute: true, closeMinute: true, openDays: true },
    });
  }

  private async resolveClass(code: string) {
    const vehicleClass = await this.prisma.vehicleClass.findUnique({ where: { code } });
    if (!vehicleClass) throw new BadRequestException(`Unknown vehicle class: ${code}`);
    return vehicleClass;
  }
}

interface SchoolSettings {
  timezone: string;
  lessonMinutes: number;
  openMinute: number;
  closeMinute: number;
  openDays: number[];
}

function overlaps(a: Slot, b: Slot): boolean {
  return a.startAt < b.endAt && b.startAt < a.endAt;
}

function minutesBetween(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / 60_000);
}

export function toBookingDto(b: BookingRow) {
  return {
    id: b.id,
    status: b.status,
    startAt: b.startAt,
    endAt: b.endAt,
    durationMinutes: minutesBetween(b.startAt, b.endAt),
    learner: b.learner,
    instructor: { id: b.instructor.id, firstName: b.instructor.user.firstName, lastName: b.instructor.user.lastName },
    vehicle: b.vehicle,
    vehicleClass: b.vehicleClass,
    location: b.location,
    notes: b.notes,
    cancelReason: b.cancelReason,
    cancelledAt: b.cancelledAt,
    rescheduleCount: b.rescheduleCount,
    attendance: b.attendance,
    actualMinutes: b.actualMinutes,
    attendanceNotes: b.attendanceNotes,
    attendanceRecordedAt: b.attendanceRecordedAt,
    feedbackRatings: b.feedbackRatings as Record<string, number> | null,
    feedbackNotes: b.feedbackNotes,
    feedbackAt: b.feedbackAt,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
  };
}
