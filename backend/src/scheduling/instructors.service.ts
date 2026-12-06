import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { Prisma } from '../generated/prisma/client';
import { ROLE_KEYS } from '../rbac/permissions';
import type {
  CreateInstructor,
  LeaveInput,
  UpdateInstructor,
  WorkingHoursInput,
} from './scheduling.schemas';

export const instructorInclude = {
  user: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      status: true,
      roles: { select: { role: { select: { key: true } } } },
    },
  },
  vehicleClasses: { include: { vehicleClass: { select: { code: true, name: true, sortOrder: true } } } },
  workingHours: { orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }] },
  leave: { where: { endAt: { gte: new Date(0) } }, orderBy: { startAt: 'asc' } },
} satisfies Prisma.InstructorInclude;

type InstructorRow = Prisma.InstructorGetPayload<{ include: typeof instructorInclude }>;

@Injectable()
export class InstructorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auth: AuthenticationContext,
  ) {}

  async list(includeInactive = false) {
    const actor = this.auth.requireUser();
    const rows = await this.prisma.instructor.findMany({
      where: { schoolId: actor.schoolId, deletedAt: null, ...(includeInactive ? {} : { isActive: true }) },
      include: this.include(),
      orderBy: [{ isActive: 'desc' }, { user: { firstName: 'asc' } }],
    });
    return rows.map(toInstructorDto);
  }

  async get(id: string) {
    return toInstructorDto(await this.findInSchool(id));
  }

  /** The signed-in user's own instructor profile, or null. */
  async mine() {
    const actor = this.auth.requireUser();
    const row = await this.prisma.instructor.findUnique({
      where: { userId: actor.id },
      include: this.include(),
    });
    return row && row.schoolId === actor.schoolId && !row.deletedAt ? toInstructorDto(row) : null;
  }

  /** Staff accounts that could be made instructors (no profile yet, not learners). */
  async candidates() {
    const actor = this.auth.requireUser();
    return this.prisma.user.findMany({
      where: {
        schoolId: actor.schoolId,
        OR: [{ instructor: null }, { instructor: { deletedAt: { not: null } } }],
        deletedAt: null,
        status: { in: ['ACTIVE', 'INVITED'] },
        roles: { none: { role: { key: ROLE_KEYS.LEARNER } } },
      },
      select: { id: true, firstName: true, lastName: true, email: true },
      orderBy: { firstName: 'asc' },
    });
  }

  async create(input: CreateInstructor) {
    const actor = this.auth.requireUser();
    const user = await this.prisma.user.findFirst({
      where: { id: input.userId, schoolId: actor.schoolId },
      include: { roles: { include: { role: true } }, instructor: true },
    });
    if (!user) throw new NotFoundException('User not found');
    if (user.roles.some((r) => r.role.key === ROLE_KEYS.LEARNER)) {
      throw new BadRequestException('A learner account cannot be an instructor');
    }
    if (user.instructor && !user.instructor.deletedAt) {
      throw new ConflictException('This person already has an instructor profile');
    }
    if (user.deletedAt) throw new NotFoundException('User not found');
    const previous = user.instructor;
    const classes = await this.resolveClasses(input.vehicleClasses);
    const school = await this.prisma.school.findUniqueOrThrow({ where: { id: actor.schoolId } });
    const hours =
      input.workingHours ??
      school.openDays.map((weekday) => ({
        weekday,
        startMinute: school.openMinute,
        endMinute: school.closeMinute,
      }));

    const created = await this.prisma.$transaction(async (tx) => {
      const profile = {
        licenceNo: input.licenceNo ?? null,
        licenceExpiry: toDate(input.licenceExpiry),
        instructorLicenceNo: input.instructorLicenceNo ?? null,
        instructorLicenceExpiry: toDate(input.instructorLicenceExpiry),
        notes: input.notes ?? null,
      };
      // A deleted profile is brought back (one profile per user; past lessons point at it).
      if (previous) {
        await tx.instructorVehicleClass.deleteMany({ where: { instructorId: previous.id } });
        await tx.instructorWorkingHours.deleteMany({ where: { instructorId: previous.id } });
        await tx.instructorLeave.deleteMany({ where: { instructorId: previous.id } });
      }
      const instructor = previous
        ? await tx.instructor.update({
            where: { id: previous.id },
            data: {
              ...profile,
              isActive: true,
              deletedAt: null,
              vehicleClasses: { create: classes.map((c) => ({ vehicleClassId: c.id })) },
              workingHours: { create: hours },
            },
          })
        : await tx.instructor.create({
            data: {
              schoolId: actor.schoolId,
              userId: user.id,
              ...profile,
              vehicleClasses: { create: classes.map((c) => ({ vehicleClassId: c.id })) },
              workingHours: { create: hours },
            },
          });
      await this.audit.record(
        {
          action: 'instructor.created',
          entityType: 'instructor',
          entityId: instructor.id,
          after: { userId: user.id, vehicleClasses: classes.map((c) => c.code) },
        },
        tx,
      );
      return instructor;
    });
    return this.get(created.id);
  }

  async update(id: string, input: UpdateInstructor) {
    const current = await this.findInSchool(id);
    const classes = input.vehicleClasses ? await this.resolveClasses(input.vehicleClasses) : null;
    if (classes && classes.length === 0) throw new BadRequestException('Choose at least one vehicle class');
    const { vehicleClasses: _c, licenceExpiry, instructorLicenceExpiry, ...rest } = input;
    await this.prisma.$transaction(async (tx) => {
      await tx.instructor.update({
        where: { id },
        data: {
          ...rest,
          ...(licenceExpiry !== undefined ? { licenceExpiry: toDate(licenceExpiry) } : {}),
          ...(instructorLicenceExpiry !== undefined
            ? { instructorLicenceExpiry: toDate(instructorLicenceExpiry) }
            : {}),
        },
      });
      if (classes) {
        await tx.instructorVehicleClass.deleteMany({ where: { instructorId: id } });
        await tx.instructorVehicleClass.createMany({
          data: classes.map((c) => ({ instructorId: id, vehicleClassId: c.id })),
        });
      }
      await this.audit.record(
        {
          action: 'instructor.updated',
          entityType: 'instructor',
          entityId: id,
          before: {
            isActive: current.isActive,
            vehicleClasses: current.vehicleClasses.map((v) => v.vehicleClass.code),
          },
          after: input,
        },
        tx,
      );
    });
    return this.get(id);
  }

  /** Replaces the weekly hours. Existing bookings are kept (they may fall outside the new hours). */
  async setWorkingHours(id: string, hours: WorkingHoursInput) {
    const current = await this.findInSchool(id);
    await this.prisma.$transaction(async (tx) => {
      await tx.instructorWorkingHours.deleteMany({ where: { instructorId: id } });
      await tx.instructorWorkingHours.createMany({
        data: hours.map((h) => ({ instructorId: id, ...h })),
      });
      await this.audit.record(
        {
          action: 'instructor.working_hours_changed',
          entityType: 'instructor',
          entityId: id,
          before: current.workingHours.map(({ weekday, startMinute, endMinute }) => ({
            weekday,
            startMinute,
            endMinute,
          })),
          after: hours,
        },
        tx,
      );
    });
    return this.get(id);
  }

  /** Adds leave. Lessons already booked in that time are returned so staff can move them. */
  async addLeave(id: string, input: LeaveInput) {
    const actor = this.auth.requireUser();
    await this.findInSchool(id);
    const startAt = new Date(input.startAt);
    const endAt = new Date(input.endAt);
    await this.prisma.$transaction(async (tx) => {
      const leave = await tx.instructorLeave.create({
        data: { instructorId: id, startAt, endAt, reason: input.reason ?? null, createdById: actor.id },
      });
      await this.audit.record(
        {
          action: 'instructor.leave_added',
          entityType: 'instructor',
          entityId: id,
          after: { leaveId: leave.id, startAt, endAt, reason: input.reason },
        },
        tx,
      );
    });
    const clashes = await this.prisma.booking.findMany({
      where: {
        instructorId: id,
        status: { in: ['CONFIRMED', 'REQUESTED'] },
        startAt: { lt: endAt },
        endAt: { gt: startAt },
      },
      select: { id: true, startAt: true, endAt: true, learner: { select: { nameWithInitials: true } } },
      orderBy: { startAt: 'asc' },
    });
    return { instructor: await this.get(id), clashingBookings: clashes };
  }

  async removeLeave(id: string, leaveId: string) {
    await this.findInSchool(id);
    const leave = await this.prisma.instructorLeave.findFirst({ where: { id: leaveId, instructorId: id } });
    if (!leave) throw new NotFoundException('Leave not found');
    await this.prisma.$transaction(async (tx) => {
      await tx.instructorLeave.delete({ where: { id: leaveId } });
      await this.audit.record(
        {
          action: 'instructor.leave_removed',
          entityType: 'instructor',
          entityId: id,
          before: { startAt: leave.startAt, endAt: leave.endAt, reason: leave.reason },
        },
        tx,
      );
    });
    return this.get(id);
  }

  /**
   * Deletes the instructor profile (not the staff account). They disappear from the
   * instructor list and booking screens; past lessons keep their name. Refused while they
   * still have future lessons. Adding them as an instructor again brings the profile back.
   */
  async remove(id: string) {
    const current = await this.findInSchool(id);
    const upcoming = await this.prisma.booking.count({
      where: { instructorId: id, status: { in: ['CONFIRMED', 'REQUESTED'] }, startAt: { gte: new Date() } },
    });
    if (upcoming > 0) {
      throw new ConflictException(
        `${current.user.firstName} has ${upcoming} upcoming lesson${upcoming === 1 ? '' : 's'}. Move them to another instructor or cancel them first.`,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.instructor.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
      await this.audit.record(
        {
          action: 'instructor.deleted',
          entityType: 'instructor',
          entityId: id,
          before: { userId: current.userId, name: `${current.user.firstName} ${current.user.lastName}` },
        },
        tx,
      );
    });
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  /** Only current and future leave is returned. */
  private include() {
    return {
      ...instructorInclude,
      leave: { where: { endAt: { gte: new Date() } }, orderBy: { startAt: 'asc' } },
    } satisfies Prisma.InstructorInclude;
  }

  private async findInSchool(id: string): Promise<InstructorRow> {
    const actor = this.auth.requireUser();
    const row = await this.prisma.instructor.findFirst({
      where: { id, schoolId: actor.schoolId, deletedAt: null },
      include: this.include(),
    });
    if (!row) throw new NotFoundException('Instructor not found');
    return row;
  }

  private async resolveClasses(codes: string[]) {
    const unique = [...new Set(codes)];
    const classes = await this.prisma.vehicleClass.findMany({
      where: { code: { in: unique }, isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
    const missing = unique.filter((c) => !classes.some((v) => v.code === c));
    if (missing.length > 0) throw new BadRequestException(`Unknown vehicle class(es): ${missing.join(', ')}`);
    return classes;
  }
}

function toDate(value: string | null | undefined): Date | null {
  return value ? new Date(value) : null;
}

function isoDay(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

export function toInstructorDto(i: InstructorRow) {
  return {
    id: i.id,
    userId: i.userId,
    firstName: i.user.firstName,
    lastName: i.user.lastName,
    email: i.user.email,
    phone: i.user.phone,
    accountStatus: i.user.status,
    hasInstructorRole: i.user.roles.some((r) => r.role.key === ROLE_KEYS.INSTRUCTOR),
    isActive: i.isActive,
    licenceNo: i.licenceNo,
    licenceExpiry: isoDay(i.licenceExpiry),
    instructorLicenceNo: i.instructorLicenceNo,
    instructorLicenceExpiry: isoDay(i.instructorLicenceExpiry),
    notes: i.notes,
    vehicleClasses: [...i.vehicleClasses]
      .sort((a, b) => a.vehicleClass.sortOrder - b.vehicleClass.sortOrder)
      .map((v) => ({ code: v.vehicleClass.code, name: v.vehicleClass.name })),
    workingHours: i.workingHours.map(({ weekday, startMinute, endMinute }) => ({
      weekday,
      startMinute,
      endMinute,
    })),
    leave: i.leave.map(({ id, startAt, endAt, reason }) => ({ id, startAt, endAt, reason })),
  };
}
