import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AuthenticationContext,
  PasswordHasher,
  PasswordResetService,
  SessionService,
  SignInService,
} from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { getRequestContext } from '../common/request-context';
import { hashToken, normalizeEmail } from '../common/tokens';
import { InvitationsService } from './invitations.service';
import { authUserInclude, toAuthUser, type AuthUser } from './auth-user';
import { LoginAttempts } from './login-attempts';

const INACTIVE_MESSAGES = {
  SUSPENDED: 'Your account is suspended. Please contact the school.',
  DEACTIVATED: 'Your account has been deactivated. Please contact the school.',
} as const;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasher,
    private readonly signInService: SignInService,
    private readonly sessions: SessionService,
    private readonly passwordReset: PasswordResetService,
    private readonly invitations: InvitationsService,
    private readonly audit: AuditService,
    private readonly auth: AuthenticationContext,
    private readonly attempts: LoginAttempts,
  ) {}

  /** FR-USER-04/05. Unknown email and wrong password answer the same, in the same time. */
  async login(emailInput: string, password: string) {
    const email = normalizeEmail(emailInput);
    this.attempts.assertNotLocked(email);
    const found = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, schoolId: true, passwordHash: true, status: true },
    });
    // verify() checks a dummy hash when there is no user or no password yet.
    const valid = await this.hasher.verify(password, found?.passwordHash);
    if (!valid || !found) {
      this.attempts.recordFailure(email);
      if (found) {
        await this.audit.record({
          action: 'auth.login_failed',
          entityType: 'user',
          entityId: found.id,
          actorId: found.id,
          schoolId: found.schoolId,
        });
      }
      throw new UnauthorizedException('Invalid email or password');
    }
    this.attempts.clear(email);
    if (found.status === 'SUSPENDED' || found.status === 'DEACTIVATED') {
      throw new ForbiddenException(INACTIVE_MESSAGES[found.status]);
    }
    if (found.status !== 'ACTIVE') {
      throw new UnauthorizedException('Invalid email or password');
    }
    if (found.passwordHash && this.hasher.needsRehash(found.passwordHash)) {
      await this.prisma.user.update({
        where: { id: found.id },
        data: { passwordHash: await this.hasher.hash(password) },
      });
    }

    await this.signInService.signIn(found.id, { method: 'password' });
    await this.prisma.user.update({
      where: { id: found.id },
      data: { lastLoginAt: new Date(), lastLoginIp: getRequestContext()?.ip ?? null },
    });
    await this.audit.record({
      action: 'auth.login',
      entityType: 'user',
      entityId: found.id,
      actorId: found.id,
      schoolId: found.schoolId,
    });
    return this.profile(found.id);
  }

  /**
   * Signs a learner in with their personal portal link (shared by WhatsApp).
   * Every failure gives the same answer, so a guessed token learns nothing.
   */
  async signInWithPortalLink(token: string) {
    const link = await this.prisma.portalLink.findUnique({
      where: { token },
      include: {
        learner: { select: { id: true, status: true, schoolId: true, user: { select: { id: true, status: true } } } },
      },
    });
    const user = link?.learner.user;
    if (
      !link ||
      link.revokedAt ||
      !user ||
      link.learner.status === 'WITHDRAWN' ||
      user.status === 'SUSPENDED' ||
      user.status === 'DEACTIVATED'
    ) {
      throw new UnauthorizedException('This link no longer works. Ask the school for a new one.');
    }
    // An emailed invitation that was never accepted: the link counts as accepting it.
    if (user.status === 'INVITED') {
      await this.prisma.user.update({ where: { id: user.id }, data: { status: 'ACTIVE' } });
    }
    await this.signInService.signIn(user.id, { method: 'portal-link' });
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.portalLink.update({
        where: { id: link.id },
        data: { lastUsedAt: now, useCount: { increment: 1 } },
      }),
      this.prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: now, lastLoginIp: getRequestContext()?.ip ?? null },
      }),
    ]);
    await this.audit.record({
      action: 'auth.login',
      entityType: 'user',
      entityId: user.id,
      actorId: user.id,
      schoolId: link.learner.schoolId,
      after: { method: 'portal-link' },
    });
    return this.profile(user.id);
  }

  async logout(user: AuthUser) {
    await this.signInService.signOut();
    await this.audit.record({ action: 'auth.logout', entityType: 'user', entityId: user.id });
  }

  /** The signed-in user with roles, permissions and school settings (GET /auth/me). */
  async profile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { ...authUserInclude, school: true, instructor: { select: { id: true } } },
    });
    if (!user) throw new UnauthorizedException();
    const auth = toAuthUser(user);
    return {
      user: {
        id: auth.id,
        email: auth.email,
        firstName: auth.firstName,
        lastName: auth.lastName,
        phone: user.phone,
        roles: auth.roles,
        permissions: auth.permissions,
        isSuperAdmin: auth.isSuperAdmin,
        lastLoginAt: user.lastLoginAt,
      },
      school: {
        id: user.school.id,
        name: user.school.name,
        // For "call the office" buttons in the learner portal.
        phone: user.school.phone,
        timezone: user.school.timezone,
        currency: user.school.currency,
        lessonMinutes: user.school.lessonMinutes,
        openMinute: user.school.openMinute,
        closeMinute: user.school.closeMinute,
        openDays: user.school.openDays,
      },
      instructorId: user.instructor?.id ?? null,
    };
  }

  forgotPassword(email: string) {
    // Returns at once whether or not the address exists; the email goes out in the background.
    this.passwordReset.request(email);
  }

  async resetPassword(token: string, password: string) {
    const result = await this.passwordReset.reset(token, password);
    if (!result) {
      throw new BadRequestException(
        'This reset link is invalid or has expired. Please request a new one.',
      );
    }
    const user = await this.prisma.user.findUnique({
      where: { id: result.userId },
      select: { schoolId: true },
    });
    await this.audit.record({
      action: 'auth.password_reset',
      entityType: 'user',
      entityId: result.userId,
      actorId: result.userId,
      schoolId: user?.schoolId ?? null,
    });
  }

  async getInvitation(token: string) {
    const invitation = await this.invitations.findValid(token);
    if (!invitation) {
      throw new NotFoundException('This invitation link is invalid or has expired.');
    }
    return {
      email: invitation.user.email,
      firstName: invitation.user.firstName,
      lastName: invitation.user.lastName,
      schoolName: invitation.user.school.name,
      expiresAt: invitation.expiresAt,
    };
  }

  /** Sets the invitee's password, activates the account and signs them in. */
  async acceptInvitation(token: string, password: string) {
    const passwordHash = await this.hasher.hash(password);
    const userId = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const invitation = await tx.invitation.findUnique({
        where: { tokenHash: hashToken(token) },
        select: { id: true, userId: true, expiresAt: true },
      });
      if (!invitation || invitation.expiresAt <= now) return null;
      // Conditional writes: of two concurrent accepts, only one wins.
      const claimed = await tx.invitation.updateMany({
        where: { id: invitation.id, acceptedAt: null, revokedAt: null },
        data: { acceptedAt: now },
      });
      if (claimed.count !== 1) return null;
      const activated = await tx.user.updateMany({
        where: { id: invitation.userId, status: 'INVITED' },
        data: { passwordHash, status: 'ACTIVE' },
      });
      if (activated.count !== 1) return null;
      const user = await tx.user.findUniqueOrThrow({
        where: { id: invitation.userId },
        select: { schoolId: true },
      });
      await this.audit.record(
        {
          action: 'user.invitation_accepted',
          entityType: 'user',
          entityId: invitation.userId,
          actorId: invitation.userId,
          schoolId: user.schoolId,
        },
        tx,
      );
      return invitation.userId;
    });
    if (!userId) {
      throw new BadRequestException('This invitation link is invalid or has expired.');
    }
    await this.signInService.signIn(userId, { method: 'password' });
    await this.prisma.user.update({
      where: { id: userId },
      data: { lastLoginAt: new Date(), lastLoginIp: getRequestContext()?.ip ?? null },
    });
    return this.profile(userId);
  }

  /** Changes the password, keeps this browser signed in and signs out every other session. */
  async changePassword(currentPassword: string, newPassword: string) {
    const actor = this.auth.requireUser();
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: actor.id },
      select: { passwordHash: true },
    });
    if (!(await this.hasher.verify(currentPassword, user.passwordHash))) {
      throw new BadRequestException('Your current password is incorrect');
    }
    await this.prisma.user.update({
      where: { id: actor.id },
      data: { passwordHash: await this.hasher.hash(newPassword) },
    });
    const rotated = await this.signInService.rotateSession();
    await this.sessions.revokeAll(actor.id, { except: rotated?.session.id });
    await this.audit.record({
      action: 'auth.password_changed',
      entityType: 'user',
      entityId: actor.id,
    });
  }
}
