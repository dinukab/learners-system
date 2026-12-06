import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticationContext, PasswordHasher, SessionService } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { InvitationsService } from '../auth/invitations.service';
import type { AuthUser } from '../auth/auth-user';
import { Prisma, type UserStatus } from '../generated/prisma/client';
import { paginate, skipTake } from '../common/pagination';
import { normalizeEmail } from '../common/tokens';
import { ROLE_KEYS } from '../rbac/permissions';
import type { InviteUser, ListUsers, UpdateUser } from './users.schemas';

const userInclude = {
  roles: { include: { role: { select: { key: true, name: true } } } },
  invitations: {
    where: { acceptedAt: null, revokedAt: null },
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: { expiresAt: true, createdAt: true },
  },
} satisfies Prisma.UserInclude;

type UserRow = Prisma.UserGetPayload<{ include: typeof userInclude }>;

export type StatusAction = 'activate' | 'suspend' | 'deactivate';

const STATUS_AUDIT_ACTION: Record<StatusAction, string> = {
  activate: 'user.activated',
  suspend: 'user.suspended',
  deactivate: 'user.deactivated',
};

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly invitations: InvitationsService,
    private readonly sessions: SessionService,
    private readonly auth: AuthenticationContext,
    private readonly hasher: PasswordHasher,
  ) {}

  async list(query: ListUsers) {
    const actor = this.auth.requireUser();
    const where: Prisma.UserWhereInput = {
      schoolId: actor.schoolId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.role ? { roles: { some: { role: { key: query.role } } } } : {}),
      ...(query.kind === 'staff'
        ? { roles: { none: { role: { key: ROLE_KEYS.LEARNER } } } }
        : query.kind === 'learner'
          ? { roles: { some: { role: { key: ROLE_KEYS.LEARNER } } } }
          : {}),
      ...(query.search
        ? {
            OR: [
              { firstName: { contains: query.search, mode: 'insensitive' } },
              { lastName: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
              { phone: { contains: query.search } },
            ],
          }
        : {}),
    };
    if (query.role && query.kind !== 'all') {
      // Both filters touch `roles`: combine them instead of overwriting.
      where.AND = [
        { roles: { some: { role: { key: query.role } } } },
        query.kind === 'staff'
          ? { roles: { none: { role: { key: ROLE_KEYS.LEARNER } } } }
          : { roles: { some: { role: { key: ROLE_KEYS.LEARNER } } } },
      ];
      delete where.roles;
    }
    const orderBy: Prisma.UserOrderByWithRelationInput[] =
      query.sort === 'name'
        ? [{ firstName: query.order }, { lastName: query.order }]
        : [{ [query.sort]: { sort: query.order, nulls: 'last' } }];

    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({ where, orderBy, ...skipTake(query), include: userInclude }),
      this.prisma.user.count({ where }),
    ]);
    return paginate(rows.map(toUserDto), total, query);
  }

  async get(id: string) {
    return toUserDto(await this.findInSchool(id));
  }

  /** FR-USER-01/02: creates the account (INVITED) and emails a set-password link. */
  async invite(input: InviteUser) {
    const actor = this.auth.requireUser();
    const email = normalizeEmail(input.email);
    const roles = await this.resolveRoles(input.roles, actor);
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('A user with this email already exists');

    // The admin chose the password: the account is ready to use, nothing is emailed.
    if (input.password) {
      const passwordHash = await this.hasher.hash(input.password);
      const created = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            schoolId: actor.schoolId,
            email,
            passwordHash,
            firstName: input.firstName,
            lastName: input.lastName,
            phone: input.phone ?? null,
            status: 'ACTIVE',
            createdById: actor.id,
            roles: { create: roles.map((r) => ({ roleId: r.id, assignedById: actor.id })) },
          },
        });
        await this.audit.record(
          {
            action: 'user.created',
            entityType: 'user',
            entityId: user.id,
            after: { email, firstName: input.firstName, lastName: input.lastName, roles: input.roles, passwordSetBy: 'admin' },
          },
          tx,
        );
        return user;
      });
      return toUserDto(await this.findInSchool(created.id));
    }

    const { user, token } = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          schoolId: actor.schoolId,
          email,
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone ?? null,
          status: 'INVITED',
          createdById: actor.id,
          roles: {
            create: roles.map((r) => ({ roleId: r.id, assignedById: actor.id })),
          },
        },
        include: userInclude,
      });
      const token = await this.invitations.create(user.id, actor.id, tx);
      await this.audit.record(
        {
          action: 'user.invited',
          entityType: 'user',
          entityId: user.id,
          after: { email, firstName: input.firstName, lastName: input.lastName, roles: input.roles },
        },
        tx,
      );
      return { user, token };
    });
    await this.invitations.send({ ...user, email: user.email! }, await this.schoolName(actor.schoolId), token);
    return toUserDto(await this.findInSchool(user.id));
  }

  async resendInvitation(id: string) {
    const actor = this.auth.requireUser();
    const user = await this.findInSchool(id);
    if (user.status !== 'INVITED') {
      throw new BadRequestException('This user has already accepted their invitation');
    }
    const email = user.email;
    if (!email) throw new BadRequestException('This account has no email address');
    const token = await this.prisma.$transaction(async (tx) => {
      const token = await this.invitations.create(user.id, actor.id, tx);
      await this.audit.record(
        { action: 'user.invitation_resent', entityType: 'user', entityId: user.id },
        tx,
      );
      return token;
    });
    await this.invitations.send({ ...user, email }, await this.schoolName(actor.schoolId), token);
    return toUserDto(await this.findInSchool(id));
  }

  async update(id: string, input: UpdateUser) {
    const actor = this.auth.requireUser();
    const user = await this.findInSchool(id);
    await this.assertCanManage(actor, user);
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.user.update({
        where: { id },
        data: input,
        include: userInclude,
      });
      await this.audit.record(
        {
          action: 'user.updated',
          entityType: 'user',
          entityId: id,
          before: pick(user, Object.keys(input)),
          after: input,
        },
        tx,
      );
      return saved;
    });
    return toUserDto(updated);
  }

  /** Replaces the user's roles. Roles are read on every request, so the change applies at once. */
  async setRoles(id: string, roleKeys: string[]) {
    const actor = this.auth.requireUser();
    if (id === actor.id) {
      throw new ForbiddenException('You cannot change your own roles');
    }
    const user = await this.findInSchool(id);
    await this.assertCanManage(actor, user);
    const roles = await this.resolveRoles(roleKeys, actor);
    const before = user.roles.map((r) => r.role.key).sort();

    await this.prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { userId: id } });
      await tx.userRole.createMany({
        data: roles.map((r) => ({ userId: id, roleId: r.id, assignedById: actor.id })),
      });
      await this.audit.record(
        {
          action: 'user.roles_changed',
          entityType: 'user',
          entityId: id,
          before: { roles: before },
          after: { roles: roles.map((r) => r.key).sort() },
        },
        tx,
      );
    });
    return toUserDto(await this.findInSchool(id));
  }

  /** FR-USER-03 (+ FR-USER-06: suspending or deactivating signs the user out everywhere). */
  async changeStatus(id: string, action: StatusAction) {
    const actor = this.auth.requireUser();
    if (id === actor.id) {
      throw new ForbiddenException('You cannot change the status of your own account');
    }
    const user = await this.findInSchool(id);
    await this.assertCanManage(actor, user);

    const next: UserStatus =
      action === 'activate' ? 'ACTIVE' : action === 'suspend' ? 'SUSPENDED' : 'DEACTIVATED';
    if (user.status === next) return toUserDto(user);
    if (action === 'activate' && !user.passwordHash) {
      throw new BadRequestException(
        'This user has not accepted their invitation yet. Resend the invitation instead.',
      );
    }
    if (action === 'suspend' && user.status !== 'ACTIVE') {
      throw new BadRequestException('Only active accounts can be suspended');
    }

    await this.prisma.$transaction(async (tx) => {
      // Conditional on the status we read: a concurrent change makes this a no-op.
      const { count } = await tx.user.updateMany({
        where: { id, status: user.status },
        data: { status: next },
      });
      if (count !== 1) throw new ConflictException('The user was changed by someone else. Reload and try again.');
      if (action === 'deactivate') {
        await tx.invitation.updateMany({
          where: { userId: id, acceptedAt: null, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      await this.audit.record(
        {
          action: STATUS_AUDIT_ACTION[action],
          entityType: 'user',
          entityId: id,
          before: { status: user.status },
          after: { status: next },
        },
        tx,
      );
    });
    if (next !== 'ACTIVE') await this.sessions.revokeAll(id);
    return toUserDto(await this.findInSchool(id));
  }

  /**
   * An admin sets a new password (e.g. the person forgot theirs and has no
   * email access). Signs them out everywhere; an invited user becomes active.
   */
  async setPassword(id: string, password: string) {
    const actor = this.auth.requireUser();
    if (id === actor.id) {
      throw new ForbiddenException('Change your own password under My account');
    }
    const user = await this.findInSchool(id);
    await this.assertCanManage(actor, user);
    if (user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
      throw new BadRequestException('Activate this account before setting a password');
    }
    const passwordHash = await this.hasher.hash(password);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { passwordHash, status: 'ACTIVE' } });
      await tx.invitation.updateMany({
        where: { userId: id, acceptedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.record({ action: 'user.password_set_by_admin', entityType: 'user', entityId: id }, tx);
    });
    await this.sessions.revokeAll(id);
    return toUserDto(await this.findInSchool(id));
  }

  /**
   * Deletes a staff member. The row stays so past records (receipts, lessons,
   * audit log) keep their name, but they disappear from lists, can't sign in,
   * lose their roles, and their email is freed for someone else.
   */
  async remove(id: string) {
    const actor = this.auth.requireUser();
    if (id === actor.id) throw new ForbiddenException('You cannot delete your own account');
    const user = await this.findInSchool(id);
    await this.assertCanManage(actor, user);
    if (user.roles.some((r) => r.role.key === ROLE_KEYS.LEARNER)) {
      throw new BadRequestException('Learner accounts are managed from the learner’s page');
    }
    const instructor = await this.prisma.instructor.findUnique({ where: { userId: id }, select: { id: true } });
    if (instructor) {
      const upcoming = await this.prisma.booking.count({
        where: { instructorId: instructor.id, status: { in: ['CONFIRMED', 'REQUESTED'] }, startAt: { gte: new Date() } },
      });
      if (upcoming > 0) {
        throw new ConflictException(
          `This instructor has ${upcoming} upcoming ${upcoming === 1 ? 'lesson' : 'lessons'}. Move or cancel ${upcoming === 1 ? 'it' : 'them'} first.`,
        );
      }
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: { deletedAt: new Date(), status: 'DEACTIVATED', email: null, passwordHash: null },
      });
      await tx.userRole.deleteMany({ where: { userId: id } });
      await tx.invitation.updateMany({
        where: { userId: id, acceptedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (instructor) await tx.instructor.update({ where: { id: instructor.id }, data: { isActive: false, deletedAt: new Date() } });
      await this.audit.record(
        {
          action: 'user.deleted',
          entityType: 'user',
          entityId: id,
          before: { email: user.email, firstName: user.firstName, lastName: user.lastName, roles: user.roles.map((r) => r.role.key) },
        },
        tx,
      );
    });
    await this.sessions.revokeAll(id);
  }

  /** FR-USER-06: signs the user out on every device. */
  async revokeSessions(id: string) {
    const actor = this.auth.requireUser();
    const user = await this.findInSchool(id);
    await this.assertCanManage(actor, user);
    await this.sessions.revokeAll(id);
    await this.audit.record({ action: 'user.sessions_revoked', entityType: 'user', entityId: id });
  }

  async activeSessions(id: string) {
    await this.findInSchool(id);
    const sessions = await this.sessions.list(id);
    return sessions.map((s) => ({
      createdAt: s.createdAt,
      lastActiveAt: s.lastActiveAt,
      expiresAt: s.expiresAt,
      metadata: s.metadata ?? null,
    }));
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  private async findInSchool(id: string): Promise<UserRow> {
    const actor = this.auth.requireUser();
    // Scoped by school: another school's user is simply "not found".
    const user = await this.prisma.user.findFirst({
      where: { id, schoolId: actor.schoolId, deletedAt: null },
      include: userInclude,
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  /**
   * Only a Super Admin may manage a Super Admin account, and nobody may manage
   * an account that holds permissions they don't have themselves (otherwise a
   * staff manager could reset an owner's password and sign in as them).
   */
  private async assertCanManage(actor: AuthUser, target: UserRow) {
    if (actor.isSuperAdmin) return;
    if (target.roles.some((r) => r.role.key === ROLE_KEYS.SUPER_ADMIN)) {
      throw new ForbiddenException('Only a Super Admin can change a Super Admin account');
    }
    const held = await this.prisma.rolePermission.findMany({
      where: { role: { users: { some: { userId: target.id } } } },
      select: { permission: { select: { key: true } } },
    });
    const beyond = held.some(
      (p) => !actor.permissions.includes(p.permission.key as AuthUser['permissions'][number]),
    );
    if (beyond) {
      throw new ForbiddenException('You cannot change an account that has more permissions than you have');
    }
  }

  /** Validates role keys; prevents granting Super Admin or roles above the actor's own permissions. */
  private async resolveRoles(keys: string[], actor: AuthUser) {
    const unique = [...new Set(keys)];
    const roles = await this.prisma.role.findMany({
      where: { key: { in: unique } },
      include: { permissions: { include: { permission: { select: { key: true } } } } },
    });
    const missing = unique.filter((k) => !roles.some((r) => r.key === k));
    if (missing.length > 0) {
      throw new BadRequestException(`Unknown role(s): ${missing.join(', ')}`);
    }
    if (!actor.isSuperAdmin) {
      if (roles.some((r) => r.key === ROLE_KEYS.SUPER_ADMIN)) {
        throw new ForbiddenException('Only a Super Admin can assign the Super Admin role');
      }
      const beyond = roles.filter((r) =>
        r.permissions.some(
          (p) => !actor.permissions.includes(p.permission.key as AuthUser['permissions'][number]),
        ),
      );
      if (beyond.length > 0) {
        throw new ForbiddenException(
          `You cannot assign a role with more permissions than you have: ${beyond.map((r) => r.name).join(', ')}`,
        );
      }
    }
    return roles;
  }

  private async schoolName(schoolId: string) {
    const school = await this.prisma.school.findUniqueOrThrow({
      where: { id: schoolId },
      select: { name: true },
    });
    return school.name;
  }
}

function toUserDto(user: UserRow) {
  const pending = user.invitations[0];
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone,
    status: user.status,
    roles: user.roles.map((r) => ({ key: r.role.key, name: r.role.name })),
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    invitation: pending
      ? { sentAt: pending.createdAt, expiresAt: pending.expiresAt, expired: pending.expiresAt <= new Date() }
      : null,
  };
}

function pick(source: object, keys: string[]) {
  return Object.fromEntries(
    keys.map((k) => [k, (source as Record<string, unknown>)[k]]),
  );
}
