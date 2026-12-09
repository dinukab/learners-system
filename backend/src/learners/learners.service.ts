import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticationContext, SessionService } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { InvitationsService } from '../auth/invitations.service';
import type { AuthUser } from '../auth/auth-user';
import { Prisma, type LearnerStatus } from '../generated/prisma/client';
import { paginate, skipTake } from '../common/pagination';
import { normalizeEmail } from '../common/tokens';
import { ROLE_KEYS } from '../rbac/permissions';
import { maskSensitive, normalizeNic, normalizePhone, splitName } from './sri-lanka';
import type {
  ChangeLearnerStatus,
  CreateLearner,
  DuplicateCheck,
  ListLearners,
  UpdateLearner,
} from './learners.schemas';

type Tx = Prisma.TransactionClient;

const learnerInclude = {
  vehicleClasses: {
    include: { vehicleClass: { select: { code: true, name: true, sortOrder: true } } },
  },
  user: {
    select: {
      id: true,
      email: true,
      status: true,
      lastLoginAt: true,
      invitations: {
        where: { acceptedAt: null, revokedAt: null },
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { createdAt: true, expiresAt: true },
      },
    },
  },
  createdBy: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.LearnerInclude;

type LearnerRow = Prisma.LearnerGetPayload<{ include: typeof learnerInclude }>;

const SENSITIVE = ['nic', 'birthCertificateNo', 'drivingLicenceNo'] as const;

/** Fields the audit log records (everything a person typed in). */
const AUDITED_FIELDS = [
  'paperRegNo',
  'registeredOn',
  'fullName',
  'nameWithInitials',
  'personalAddress',
  'officeAddress',
  'telephone',
  'mobile',
  'email',
  'nic',
  'birthCertificateNo',
  'drivingLicenceNo',
  'dateOfBirth',
  'heightCm',
  'nationality',
  'district',
  'dsOffice',
  'olQualification',
  'alQualification',
  'occupation',
  'notes',
] as const;

export interface DuplicateMatch {
  id: string;
  registrationNo: string;
  fullName: string;
  dateOfBirth: string;
  status: LearnerStatus;
  reasons: string[];
}

@Injectable()
export class LearnersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly invitations: InvitationsService,
    private readonly sessions: SessionService,
    private readonly auth: AuthenticationContext,
  ) {}

  async list(query: ListLearners) {
    const actor = this.auth.requireUser();
    const and: Prisma.LearnerWhereInput[] = [{ schoolId: actor.schoolId, deletedAt: null }];
    if (query.status) and.push({ status: query.status });
    if (query.year) and.push({ registrationYear: query.year });
    if (query.district) and.push({ district: query.district });
    if (query.registeredFrom || query.registeredTo) {
      and.push({
        registeredOn: {
          ...(query.registeredFrom ? { gte: new Date(query.registeredFrom) } : {}),
          ...(query.registeredTo ? { lte: new Date(query.registeredTo) } : {}),
        },
      });
    }
    if (query.vehicleClass) {
      and.push({ vehicleClasses: { some: { vehicleClass: { code: query.vehicleClass } } } });
    }
    if (query.search) {
      const s = query.search;
      const digits = normalizePhone(s);
      const or: Prisma.LearnerWhereInput[] = [
        { registrationNo: { contains: s, mode: 'insensitive' } },
        { paperRegNo: { contains: s, mode: 'insensitive' } },
        { fullName: { contains: s, mode: 'insensitive' } },
        { nameWithInitials: { contains: s, mode: 'insensitive' } },
        { email: { contains: s, mode: 'insensitive' } },
        // Exact NIC only: a search shouldn't reveal partial numbers.
        { nic: normalizeNic(s) },
      ];
      if (digits.length >= 4) {
        or.push({ mobile: { contains: digits } }, { telephone: { contains: digits } });
      }
      and.push({ OR: or });
    }
    const where: Prisma.LearnerWhereInput = { AND: and };
    const orderBy: Prisma.LearnerOrderByWithRelationInput[] =
      query.sort === 'name'
        ? [{ fullName: query.order }]
        : query.sort === 'createdAt'
          ? [{ createdAt: query.order }]
          : [{ registrationYear: query.order }, { registrationSeq: query.order }];

    const [rows, total] = await Promise.all([
      this.prisma.learner.findMany({ where, orderBy, ...skipTake(query), include: learnerInclude }),
      this.prisma.learner.count({ where }),
    ]);
    const canSee = this.canSeeSensitive(actor);
    return paginate(
      rows.map((r) => toLearnerDto(r, canSee)),
      total,
      query,
    );
  }

  async get(id: string) {
    const actor = this.auth.requireUser();
    return toLearnerDto(await this.findInSchool(id), this.canSeeSensitive(actor));
  }

  /** The signed-in learner's own record (portal). */
  async mine() {
    const actor = this.auth.requireUser();
    const learner = await this.prisma.learner.findFirst({
      where: { userId: actor.id, schoolId: actor.schoolId, deletedAt: null },
      include: learnerInclude,
    });
    if (!learner) throw new NotFoundException('No learner record is linked to your account');
    return toLearnerDto(learner, true);
  }

  /** Likely existing records for the details being registered (FR-LEARN duplicate check). */
  async findDuplicates(input: DuplicateCheck): Promise<DuplicateMatch[]> {
    const actor = this.auth.requireUser();
    const or: Prisma.LearnerWhereInput[] = [];
    if (input.nic) or.push({ nic: input.nic });
    if (input.birthCertificateNo) {
      or.push({ birthCertificateNo: { equals: input.birthCertificateNo, mode: 'insensitive' } });
    }
    const phones = [input.mobile, input.telephone].filter((p): p is string => !!p && p.length >= 7);
    for (const p of phones) or.push({ mobile: p }, { telephone: p });
    if (input.email) or.push({ email: input.email });
    if (input.dateOfBirth) or.push({ dateOfBirth: new Date(input.dateOfBirth) });
    if (or.length === 0) return [];

    const candidates = await this.prisma.learner.findMany({
      where: {
        schoolId: actor.schoolId,
        deletedAt: null,
        OR: or,
        ...(input.excludeId ? { id: { not: input.excludeId } } : {}),
      },
      take: 50,
      orderBy: { createdAt: 'desc' },
    });

    const matches: DuplicateMatch[] = [];
    for (const c of candidates) {
      const reasons: string[] = [];
      if (input.nic && c.nic === input.nic) reasons.push('Same NIC number');
      if (
        input.birthCertificateNo &&
        c.birthCertificateNo?.toLowerCase() === input.birthCertificateNo.toLowerCase()
      ) {
        reasons.push('Same birth certificate number');
      }
      if (phones.some((p) => p === c.mobile || p === c.telephone)) reasons.push('Same phone number');
      if (input.email && c.email === input.email) reasons.push('Same email');
      if (
        input.dateOfBirth &&
        isoDay(c.dateOfBirth) === input.dateOfBirth &&
        input.fullName &&
        similarNames(input.fullName, c.fullName)
      ) {
        reasons.push('Same date of birth and similar name');
      }
      if (reasons.length > 0) {
        matches.push({
          id: c.id,
          registrationNo: c.registrationNo,
          fullName: c.fullName,
          dateOfBirth: isoDay(c.dateOfBirth),
          status: c.status,
          reasons,
        });
      }
    }
    return matches.slice(0, 10);
  }

  /** Registers a learner from the paper form and, optionally, emails a portal invitation. */
  async create(input: CreateLearner) {
    const actor = this.auth.requireUser();
    const email = input.email ? normalizeEmail(input.email) : null;
    await this.assertUnique(actor.schoolId, { nic: input.nic ?? null, email });
    if (input.createPortalAccount && email) await this.assertEmailFreeForAccount(email);
    const classes = await this.resolveClasses(input.vehicleClasses);

    const registeredOn = input.registeredOn ?? (await this.schoolToday(actor.schoolId));
    const year = Number(registeredOn.slice(0, 4));

    const { learnerId, invite } = await this.prisma.$transaction(async (tx) => {
      const seq = await this.nextSequence(tx, actor.schoolId, year);
      const registrationNo = `${year}/${String(seq).padStart(4, '0')}`;
      const learner = await tx.learner.create({
        data: {
          schoolId: actor.schoolId,
          registrationNo,
          registrationYear: year,
          registrationSeq: seq,
          registeredOn: new Date(registeredOn),
          paperRegNo: input.paperRegNo ?? null,
          fullName: input.fullName,
          nameWithInitials: input.nameWithInitials,
          personalAddress: input.personalAddress,
          officeAddress: input.officeAddress ?? null,
          telephone: input.telephone ?? null,
          mobile: input.mobile ?? null,
          email,
          nic: input.nic ?? null,
          birthCertificateNo: input.birthCertificateNo ?? null,
          drivingLicenceNo: input.drivingLicenceNo ?? null,
          dateOfBirth: new Date(input.dateOfBirth),
          heightCm: input.heightCm ?? null,
          nationality: input.nationality ?? null,
          district: input.district,
          dsOffice: input.dsOffice ?? null,
          olQualification: input.olQualification ?? null,
          alQualification: input.alQualification ?? null,
          occupation: input.occupation ?? null,
          notes: input.notes ?? null,
          status: 'REGISTERED',
          createdById: actor.id,
          vehicleClasses: { create: classes.map((c) => ({ vehicleClassId: c.id })) },
        },
      });
      await this.audit.record(
        {
          action: 'learner.registered',
          entityType: 'learner',
          entityId: learner.id,
          after: {
            registrationNo,
            fullName: learner.fullName,
            vehicleClasses: classes.map((c) => c.code),
          },
        },
        tx,
      );
      const invite =
        input.createPortalAccount && email
          ? await this.createAccount(tx, learner.id, email, input.nameWithInitials, actor)
          : null;
      return { learnerId: learner.id, invite };
    });

    if (invite) await this.sendInvite(invite, actor.schoolId);
    return this.get(learnerId);
  }

  async update(id: string, input: UpdateLearner) {
    const actor = this.auth.requireUser();
    const current = await this.findInSchool(id);
    const email = input.email === undefined ? undefined : input.email ? normalizeEmail(input.email) : null;

    // Rules that span fields are checked against the record after the change.
    const merged = {
      mobile: input.mobile === undefined ? current.mobile : input.mobile,
      telephone: input.telephone === undefined ? current.telephone : input.telephone,
      nic: input.nic === undefined ? current.nic : input.nic,
      birthCertificateNo:
        input.birthCertificateNo === undefined ? current.birthCertificateNo : input.birthCertificateNo,
    };
    if (!merged.mobile && !merged.telephone) {
      throw new BadRequestException('Enter a mobile or telephone number');
    }
    if (!merged.nic && !merged.birthCertificateNo) {
      throw new BadRequestException('Enter the NIC or birth certificate number');
    }
    if (current.userId && email !== undefined && email !== current.email) {
      throw new BadRequestException(
        'This learner has a portal account; the email is their sign-in and can’t be changed here',
      );
    }
    await this.assertUnique(
      actor.schoolId,
      {
        nic: input.nic !== undefined && input.nic !== current.nic ? input.nic : null,
        email: email !== undefined && email !== current.email ? email : null,
      },
      id,
    );
    const classes = input.vehicleClasses ? await this.resolveClasses(input.vehicleClasses) : null;

    const { vehicleClasses: _ignored, registeredOn, dateOfBirth, ...rest } = input;
    const data: Prisma.LearnerUpdateInput = {
      ...rest,
      ...(email !== undefined ? { email } : {}),
      ...(registeredOn ? { registeredOn: new Date(registeredOn) } : {}),
      ...(dateOfBirth ? { dateOfBirth: new Date(dateOfBirth) } : {}),
    };

    const changed = diff(current, input, email);
    const beforeClasses = current.vehicleClasses.map((v) => v.vehicleClass.code).sort();
    const afterClasses = classes?.map((c) => c.code).sort();
    const classesChanged = !!afterClasses && afterClasses.join() !== beforeClasses.join();

    await this.prisma.$transaction(async (tx) => {
      await tx.learner.update({ where: { id }, data });
      if (classes && classesChanged) {
        await tx.learnerVehicleClass.deleteMany({ where: { learnerId: id } });
        await tx.learnerVehicleClass.createMany({
          data: classes.map((c) => ({ learnerId: id, vehicleClassId: c.id })),
        });
      }
      if (Object.keys(changed.after).length > 0 || classesChanged) {
        await this.audit.record(
          {
            action: 'learner.updated',
            entityType: 'learner',
            entityId: id,
            before: { ...changed.before, ...(classesChanged ? { vehicleClasses: beforeClasses } : {}) },
            after: { ...changed.after, ...(classesChanged ? { vehicleClasses: afterClasses } : {}) },
          },
          tx,
        );
      }
    });
    return this.get(id);
  }

  async changeStatus(id: string, input: ChangeLearnerStatus) {
    const actor = this.auth.requireUser();
    if (
      input.status === 'WITHDRAWN' &&
      !actor.isSuperAdmin &&
      !actor.permissions.includes('learner.deactivate')
    ) {
      throw new ForbiddenException('You don’t have permission to withdraw learners');
    }
    const learner = await this.findInSchool(id);
    if (learner.status === input.status) return this.get(id);

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.learner.updateMany({
        where: { id, status: learner.status },
        data: { status: input.status },
      });
      if (count !== 1) {
        throw new ConflictException('The learner was changed by someone else. Reload and try again.');
      }
      // A withdrawn learner loses portal access; re-activating doesn't restore it automatically.
      if (input.status === 'WITHDRAWN' && learner.userId) {
        await tx.user.update({ where: { id: learner.userId }, data: { status: 'DEACTIVATED' } });
        await tx.invitation.updateMany({
          where: { userId: learner.userId, acceptedAt: null, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      await this.audit.record(
        {
          action: 'learner.status_changed',
          entityType: 'learner',
          entityId: id,
          before: { status: learner.status },
          after: { status: input.status, ...(input.reason ? { reason: input.reason } : {}) },
        },
        tx,
      );
    });
    if (input.status === 'WITHDRAWN' && learner.userId) await this.sessions.revokeAll(learner.userId);
    return this.get(id);
  }

  /**
   * Deletes a learner. They disappear from lists, search, bookings, fees and reports, and
   * lose portal access; receipts and lesson history keep their name, and their NIC/email can
   * be registered again. Refused while lessons or exams are coming up or money is owed either way.
   */
  async remove(id: string) {
    const learner = await this.findInSchool(id);
    const now = new Date();
    const today = new Date(now.toISOString().slice(0, 10));
    const [lessons, exams, charged, paid, adjusted] = await Promise.all([
      this.prisma.booking.count({
        where: { learnerId: id, status: { in: ['CONFIRMED', 'REQUESTED'] }, endAt: { gt: now } },
      }),
      this.prisma.exam.count({ where: { learnerId: id, result: 'SCHEDULED', examDate: { gte: today } } }),
      this.prisma.charge.aggregate({ where: { learnerId: id, voidedAt: null }, _sum: { amountCents: true } }),
      this.prisma.payment.aggregate({ where: { learnerId: id }, _sum: { amountCents: true } }),
      this.prisma.paymentAdjustment.aggregate({ where: { payment: { learnerId: id } }, _sum: { amountCents: true } }),
    ]);
    const plural = (n: number, word: string) => `${n} upcoming ${word}${n === 1 ? '' : 's'}`;
    if (lessons > 0 || exams > 0) {
      const what = [lessons ? plural(lessons, 'lesson') : null, exams ? plural(exams, 'exam') : null].filter(Boolean).join(' and ');
      throw new ConflictException(`${learner.nameWithInitials} has ${what}. Cancel or remove them first.`);
    }
    const balance =
      (charged._sum.amountCents ?? 0) - (paid._sum.amountCents ?? 0) + (adjusted._sum.amountCents ?? 0);
    if (balance !== 0) {
      throw new ConflictException(
        balance > 0
          ? `${learner.nameWithInitials} still owes money. Record the payment or void the fee first.`
          : `${learner.nameWithInitials} has money in credit. Refund it first.`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.learner.update({ where: { id }, data: { deletedAt: now } });
      await tx.portalLink.updateMany({ where: { learnerId: id, revokedAt: null }, data: { revokedAt: now } });
      if (learner.userId) {
        await tx.user.update({
          where: { id: learner.userId },
          data: { status: 'DEACTIVATED', deletedAt: now, email: null, passwordHash: null },
        });
        await tx.invitation.updateMany({
          where: { userId: learner.userId, acceptedAt: null, revokedAt: null },
          data: { revokedAt: now },
        });
      }
      await this.audit.record(
        {
          action: 'learner.deleted',
          entityType: 'learner',
          entityId: id,
          before: { registrationNo: learner.registrationNo, fullName: learner.fullName, status: learner.status },
        },
        tx,
      );
    });
    if (learner.userId) await this.sessions.revokeAll(learner.userId);
  }

  /** Creates the portal account (or resends a pending invitation). */
  async invitePortal(id: string) {
    const actor = this.auth.requireUser();
    const learner = await this.findInSchool(id);
    if (!learner.email) {
      throw new BadRequestException('Add the learner’s email address first');
    }
    if (learner.status === 'WITHDRAWN') {
      throw new BadRequestException('This learner is withdrawn');
    }
    let invite: PendingInvite;
    if (learner.user) {
      if (learner.user.status !== 'INVITED') {
        throw new BadRequestException('This learner already has an active portal account');
      }
      const userId = learner.user.id;
      invite = await this.prisma.$transaction(async (tx) => {
        const token = await this.invitations.create(userId, actor.id, tx);
        await this.audit.record(
          { action: 'learner.portal_invite_resent', entityType: 'learner', entityId: id },
          tx,
        );
        return { email: learner.email!, firstName: splitName(learner.nameWithInitials).firstName, token };
      });
    } else {
      await this.assertEmailFreeForAccount(learner.email);
      invite = await this.prisma.$transaction((tx) =>
        this.createAccount(tx, id, learner.email!, learner.nameWithInitials, actor),
      );
    }
    await this.sendInvite(invite, actor.schoolId);
    return this.get(id);
  }

  /** Audit entries about this learner, newest first. */
  async timeline(id: string) {
    await this.findInSchool(id);
    const viewer = this.auth.requireUser();
    // Money entries only for staff who may see payments.
    const seesFinance = viewer.isSuperAdmin || viewer.permissions.includes('payment.read');
    const entries = await this.prisma.auditLog.findMany({
      where: {
        entityType: 'learner',
        entityId: id,
        ...(seesFinance ? {} : { NOT: { action: { startsWith: 'finance.' } } }),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { actor: { select: { id: true, firstName: true, lastName: true } } },
    });
    const canSee = this.canSeeSensitive(this.auth.requireUser());
    return entries.map((e) => ({
      id: e.id,
      action: e.action,
      createdAt: e.createdAt,
      actor: e.actor,
      before: canSee ? e.before : maskAuditValues(e.before),
      after: canSee ? e.after : maskAuditValues(e.after),
    }));
  }

  vehicleClasses() {
    return this.prisma.vehicleClass.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
      select: { code: true, name: true, description: true },
    });
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  private canSeeSensitive(actor: AuthUser) {
    return actor.isSuperAdmin || actor.permissions.includes('learner.read_sensitive');
  }

  private async findInSchool(id: string): Promise<LearnerRow> {
    const actor = this.auth.requireUser();
    const learner = await this.prisma.learner.findFirst({
      where: { id, schoolId: actor.schoolId, deletedAt: null },
      include: learnerInclude,
    });
    if (!learner) throw new NotFoundException('Learner not found');
    return learner;
  }

  /** Atomic per-school, per-year counter; rolls back with the transaction. */
  private async nextSequence(tx: Tx, schoolId: string, year: number): Promise<number> {
    const rows = await tx.$queryRaw<{ last_seq: number }[]>`
      INSERT INTO learner_counters (school_id, year, last_seq)
      VALUES (${schoolId}::uuid, ${year}, 1)
      ON CONFLICT (school_id, year)
      DO UPDATE SET last_seq = learner_counters.last_seq + 1
      RETURNING last_seq`;
    return Number(rows[0].last_seq);
  }

  private async assertUnique(
    schoolId: string,
    { nic, email }: { nic: string | null; email: string | null },
    excludeId?: string,
  ) {
    const notSelf = excludeId ? { id: { not: excludeId } } : {};
    if (nic) {
      const found = await this.prisma.learner.findFirst({
        where: { schoolId, nic, deletedAt: null, ...notSelf },
        select: { registrationNo: true, fullName: true },
      });
      if (found) {
        throw new ConflictException(
          `This NIC is already registered to ${found.fullName} (${found.registrationNo})`,
        );
      }
    }
    if (email) {
      const found = await this.prisma.learner.findFirst({
        where: { schoolId, email, deletedAt: null, ...notSelf },
        select: { registrationNo: true, fullName: true },
      });
      if (found) {
        throw new ConflictException(
          `This email is already used by ${found.fullName} (${found.registrationNo})`,
        );
      }
    }
  }

  private async assertEmailFreeForAccount(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (user) {
      throw new ConflictException('A user account with this email already exists');
    }
  }

  private async resolveClasses(codes: string[]) {
    const unique = [...new Set(codes)];
    const classes = await this.prisma.vehicleClass.findMany({
      where: { code: { in: unique }, isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
    const missing = unique.filter((c) => !classes.some((v) => v.code === c));
    if (missing.length > 0) {
      throw new BadRequestException(`Unknown vehicle class(es): ${missing.join(', ')}`);
    }
    return classes;
  }

  private async createAccount(
    tx: Tx,
    learnerId: string,
    email: string,
    nameWithInitials: string,
    actor: AuthUser,
  ): Promise<PendingInvite> {
    const role = await tx.role.findUniqueOrThrow({ where: { key: ROLE_KEYS.LEARNER } });
    const { firstName, lastName } = splitName(nameWithInitials);
    const user = await tx.user.create({
      data: {
        schoolId: actor.schoolId,
        email,
        firstName,
        lastName,
        status: 'INVITED',
        createdById: actor.id,
        roles: { create: { roleId: role.id, assignedById: actor.id } },
      },
    });
    await tx.learner.update({ where: { id: learnerId }, data: { userId: user.id } });
    const token = await this.invitations.create(user.id, actor.id, tx);
    await this.audit.record(
      { action: 'learner.portal_invited', entityType: 'learner', entityId: learnerId, after: { email } },
      tx,
    );
    return { email, firstName, token };
  }

  private async sendInvite(invite: PendingInvite, schoolId: string) {
    const school = await this.prisma.school.findUniqueOrThrow({
      where: { id: schoolId },
      select: { name: true },
    });
    await this.invitations.send(invite, school.name, invite.token);
  }

  /** Today's date (YYYY-MM-DD) in the school's time zone. */
  private async schoolToday(schoolId: string): Promise<string> {
    const school = await this.prisma.school.findUniqueOrThrow({
      where: { id: schoolId },
      select: { timezone: true },
    });
    return new Intl.DateTimeFormat('en-CA', { timeZone: school.timezone }).format(new Date());
  }
}

interface PendingInvite {
  email: string;
  firstName: string;
  token: string;
}

export function toLearnerDto(l: LearnerRow, canSeeSensitive: boolean) {
  const sensitive = (v: string | null) => (canSeeSensitive ? v : maskSensitive(v));
  const pending = l.user?.invitations[0];
  return {
    id: l.id,
    registrationNo: l.registrationNo,
    paperRegNo: l.paperRegNo,
    registeredOn: isoDay(l.registeredOn),
    status: l.status,
    fullName: l.fullName,
    nameWithInitials: l.nameWithInitials,
    vehicleClasses: [...l.vehicleClasses]
      .sort((a, b) => a.vehicleClass.sortOrder - b.vehicleClass.sortOrder)
      .map((v) => ({ code: v.vehicleClass.code, name: v.vehicleClass.name })),
    personalAddress: l.personalAddress,
    officeAddress: l.officeAddress,
    telephone: l.telephone,
    mobile: l.mobile,
    email: l.email,
    nic: sensitive(l.nic),
    birthCertificateNo: sensitive(l.birthCertificateNo),
    drivingLicenceNo: sensitive(l.drivingLicenceNo),
    sensitiveHidden: !canSeeSensitive,
    dateOfBirth: isoDay(l.dateOfBirth),
    heightCm: l.heightCm,
    nationality: l.nationality,
    district: l.district,
    dsOffice: l.dsOffice,
    olQualification: l.olQualification,
    alQualification: l.alQualification,
    occupation: l.occupation,
    notes: l.notes,
    portalAccount: l.user
      ? {
          userId: l.user.id,
          status: l.user.status,
          lastLoginAt: l.user.lastLoginAt,
          invitation: pending
            ? { sentAt: pending.createdAt, expiresAt: pending.expiresAt, expired: pending.expiresAt <= new Date() }
            : null,
        }
      : null,
    createdBy: l.createdBy,
    createdAt: l.createdAt,
    updatedAt: l.updatedAt,
  };
}

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function nameTokens(name: string): Set<string> {
  return new Set(
    name
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((t) => t.length >= 3),
  );
}

/** Shares at least two name words (or one, when a name has a single long word). */
export function similarNames(a: string, b: string): boolean {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  return shared >= Math.min(2, ta.size, tb.size) && shared > 0;
}

function diff(current: LearnerRow, input: UpdateLearner, email: string | null | undefined) {
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const field of AUDITED_FIELDS) {
    let next: unknown = field === 'email' ? email : input[field];
    if (next === undefined) continue;
    let prev: unknown = current[field];
    if (prev instanceof Date) prev = isoDay(prev);
    if (next instanceof Date) next = isoDay(next);
    if (prev !== next) {
      before[field] = prev;
      after[field] = next;
    }
  }
  return { before, after };
}

function maskAuditValues(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const out: Record<string, unknown> = { ...(value as Record<string, unknown>) };
  for (const key of SENSITIVE) {
    if (typeof out[key] === 'string') out[key] = maskSensitive(out[key] as string);
  }
  return out;
}
