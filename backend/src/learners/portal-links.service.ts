import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticationContext, SessionService } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ROLE_KEYS } from '../rbac/permissions';
import type { Env } from '../config/env';
import { splitName } from './sri-lanka';

type Tx = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

/** 32 random bytes, base64url: 43 characters, 256 bits. */
export function newPortalToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Personal portal links for learners, shared by WhatsApp. Opening the link
 * signs the learner in (see AuthService.signInWithPortalLink), so learners
 * without email or passwords can still use the portal.
 */
@Injectable()
export class PortalLinksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** The learner's active link, or null when none has been made yet. */
  async current(learnerId: string) {
    await this.findLearner(learnerId);
    const link = await this.prisma.portalLink.findFirst({ where: { learnerId, revokedAt: null } });
    return link ? this.toDto(link) : null;
  }

  /** Returns the active link, creating the portal account and link if needed. */
  async getOrCreate(learnerId: string) {
    const learner = await this.findLearner(learnerId);
    this.assertCanHaveLink(learner);
    const existing = await this.prisma.portalLink.findFirst({ where: { learnerId, revokedAt: null } });
    if (existing) return this.toDto(existing);
    const link = await this.prisma.$transaction(async (tx) => {
      await this.ensureAccount(tx, learner);
      const created = await tx.portalLink.create({
        data: { learnerId, token: newPortalToken(), createdById: this.auth.requireUser().id },
      });
      await this.audit.record({ action: 'learner.portal_link_created', entityType: 'learner', entityId: learnerId }, tx);
      return created;
    });
    return this.toDto(link);
  }

  /**
   * Makes a new link and stops the old one working. Anyone already signed in
   * with the old link is signed out too (the usual reason is a link shared by mistake).
   */
  async reset(learnerId: string) {
    const learner = await this.findLearner(learnerId);
    this.assertCanHaveLink(learner);
    const link = await this.prisma.$transaction(async (tx) => {
      await tx.portalLink.updateMany({ where: { learnerId, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.ensureAccount(tx, learner);
      const created = await tx.portalLink.create({
        data: { learnerId, token: newPortalToken(), createdById: this.auth.requireUser().id },
      });
      await this.audit.record({ action: 'learner.portal_link_reset', entityType: 'learner', entityId: learnerId }, tx);
      return created;
    });
    if (learner.userId) await this.sessions.revokeAll(learner.userId);
    return this.toDto(link);
  }

  private async findLearner(id: string) {
    const learner = await this.prisma.learner.findFirst({
      where: { id, schoolId: this.auth.requireUser().schoolId, deletedAt: null },
      select: {
        id: true,
        schoolId: true,
        status: true,
        email: true,
        nameWithInitials: true,
        userId: true,
        user: { select: { status: true } },
      },
    });
    if (!learner) throw new NotFoundException('Learner not found');
    return learner;
  }

  private assertCanHaveLink(learner: Awaited<ReturnType<PortalLinksService['findLearner']>>) {
    if (learner.status === 'WITHDRAWN') throw new BadRequestException('This learner is withdrawn');
    if (learner.user && (learner.user.status === 'SUSPENDED' || learner.user.status === 'DEACTIVATED')) {
      throw new BadRequestException('This learner’s portal account is switched off');
    }
  }

  /** A learner with no portal account gets one (no password; email only if it's free). */
  private async ensureAccount(tx: Tx, learner: Awaited<ReturnType<PortalLinksService['findLearner']>>) {
    if (learner.userId) return;
    const actor = this.auth.requireUser();
    const role = await tx.role.findUniqueOrThrow({ where: { key: ROLE_KEYS.LEARNER } });
    const emailTaken = learner.email
      ? await tx.user.count({ where: { email: learner.email } })
      : 1;
    const { firstName, lastName } = splitName(learner.nameWithInitials);
    const user = await tx.user.create({
      data: {
        schoolId: learner.schoolId,
        email: emailTaken ? null : learner.email,
        firstName,
        lastName,
        status: 'ACTIVE',
        createdById: actor.id,
        roles: { create: { roleId: role.id, assignedById: actor.id } },
      },
    });
    await tx.learner.update({ where: { id: learner.id }, data: { userId: user.id } });
    learner.userId = user.id;
  }

  private toDto(link: { token: string; createdAt: Date; lastUsedAt: Date | null; useCount: number }) {
    const origin = new URL(this.config.get('FRONTEND_URL', { infer: true })).origin;
    return {
      url: `${origin}/p/${link.token}`,
      createdAt: link.createdAt,
      lastUsedAt: link.lastUsedAt,
      useCount: link.useCount,
    };
  }
}
