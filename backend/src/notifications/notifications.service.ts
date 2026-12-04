import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticationContext } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service';
import type { Env } from '../config/env';
import type { PermissionKey } from '../rbac/permissions';

export interface NotifyInput {
  schoolId: string;
  userIds: (string | null | undefined)[];
  type: string;
  title: string;
  body: string;
  /** Page to open in the app, e.g. "/portal/schedule". */
  link?: string | null;
  /** Also send an email. */
  email?: boolean;
  /** Same key for the same user is only ever notified once. */
  dedupeKey?: string;
}

/**
 * In-app notifications (the bell) and queued emails. Sending never throws:
 * a booking or payment must not fail because a notification couldn't be made.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly auth: AuthenticationContext,
  ) {}

  /** Returns how many users were newly notified. */
  async notify(input: NotifyInput): Promise<number> {
    try {
      const ids = [...new Set(input.userIds.filter((id): id is string => !!id))];
      if (ids.length === 0) return 0;
      // Only people who can sign in.
      const users = await this.prisma.user.findMany({
        where: { id: { in: ids }, schoolId: input.schoolId, status: 'ACTIVE' },
        select: { id: true, email: true, firstName: true },
      });
      if (users.length === 0) return 0;
      const created = await this.prisma.notification.createManyAndReturn({
        data: users.map((u) => ({
          schoolId: input.schoolId,
          userId: u.id,
          type: input.type,
          title: input.title,
          body: input.body,
          link: input.link ?? null,
          dedupeKey: input.dedupeKey ?? null,
        })),
        skipDuplicates: true,
        select: { id: true, userId: true },
      });
      if (input.email && created.length) {
        const school = await this.prisma.school.findUniqueOrThrow({ where: { id: input.schoolId }, select: { name: true } });
        const origin = new URL(this.config.get('FRONTEND_URL', { infer: true })).origin;
        const byId = new Map(users.map((u) => [u.id, u]));
        // Learners on a WhatsApp portal link have no email: in-app only for them.
        const withEmail = created.filter((n) => byId.get(n.userId)?.email);
        await this.prisma.emailDelivery.createMany({
          data: withEmail.map((n) => {
            const user = byId.get(n.userId)!;
            return {
              schoolId: input.schoolId,
              notificationId: n.id,
              to: user.email!,
              subject: `${input.title} · ${school.name}`,
              text: [
                `Hello ${user.firstName},`,
                '',
                input.body,
                ...(input.link ? ['', `Open: ${origin}${input.link}`] : []),
                '',
                school.name,
              ].join('\n'),
            };
          }),
        });
      }
      return created.length;
    } catch (error) {
      this.logger.error(`Could not create "${input.type}" notification`, error instanceof Error ? error.stack : error);
      return 0;
    }
  }

  /** Active staff in a school holding a permission (Super Admins always count). */
  async staffWith(schoolId: string, permission: PermissionKey): Promise<string[]> {
    const users = await this.prisma.user.findMany({
      where: {
        schoolId,
        status: 'ACTIVE',
        roles: {
          some: {
            role: {
              OR: [{ key: 'super_admin' }, { permissions: { some: { permission: { key: permission } } } }],
            },
          },
        },
      },
      select: { id: true },
    });
    return users.map((u) => u.id);
  }

  // ─── The signed-in user's bell ───────────────────────────────────────────

  async mine(limit = 30) {
    const actor = this.auth.requireUser();
    const [items, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId: actor.id },
        orderBy: { createdAt: 'desc' },
        take: limit,
        select: { id: true, type: true, title: true, body: true, link: true, readAt: true, createdAt: true },
      }),
      this.prisma.notification.count({ where: { userId: actor.id, readAt: null } }),
    ]);
    return { unread, items };
  }

  async unreadCount() {
    const actor = this.auth.requireUser();
    return { unread: await this.prisma.notification.count({ where: { userId: actor.id, readAt: null } }) };
  }

  async markRead(id: string) {
    const actor = this.auth.requireUser();
    const { count } = await this.prisma.notification.updateMany({
      where: { id, userId: actor.id, readAt: null },
      data: { readAt: new Date() },
    });
    if (count === 0) {
      const exists = await this.prisma.notification.count({ where: { id, userId: actor.id } });
      if (!exists) throw new NotFoundException('Notification not found');
    }
    return this.unreadCount();
  }

  async markAllRead() {
    const actor = this.auth.requireUser();
    await this.prisma.notification.updateMany({ where: { userId: actor.id, readAt: null }, data: { readAt: new Date() } });
    return { unread: 0 };
  }

  // ─── Email log (admins) ──────────────────────────────────────────────────

  async emailLog(status?: 'PENDING' | 'SENT' | 'FAILED') {
    const actor = this.auth.requireUser();
    const where = { schoolId: actor.schoolId, ...(status ? { status } : {}) };
    const [rows, counts] = await Promise.all([
      this.prisma.emailDelivery.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          to: true,
          subject: true,
          status: true,
          attempts: true,
          lastError: true,
          nextAttemptAt: true,
          sentAt: true,
          createdAt: true,
        },
      }),
      this.prisma.emailDelivery.groupBy({ by: ['status'], where: { schoolId: actor.schoolId }, _count: true }),
    ]);
    return {
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) as Partial<Record<'PENDING' | 'SENT' | 'FAILED', number>>,
      emails: rows,
    };
  }

  async retryEmail(id: string) {
    const actor = this.auth.requireUser();
    const { count } = await this.prisma.emailDelivery.updateMany({
      where: { id, schoolId: actor.schoolId, status: 'FAILED' },
      data: { status: 'PENDING', attempts: 0, nextAttemptAt: new Date(), lastError: null },
    });
    if (count === 0) throw new NotFoundException('No failed email with that id');
    return { ok: true };
  }
}
