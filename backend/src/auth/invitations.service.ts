import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import type { Prisma } from '../generated/prisma/client';
import { generateToken, hashToken } from '../common/tokens';
import type { Env } from '../config/env';

type Tx = Prisma.TransactionClient;

/**
 * Account invitations (FR-USER-02): staff never choose or share passwords.
 * The invitee gets a single-use link and sets their own password.
 */
@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /**
   * Creates a new invitation (revoking any pending ones) and returns the raw
   * token. Call `send()` after the surrounding transaction commits.
   */
  async create(userId: string, createdById: string | null, tx: Tx): Promise<string> {
    const token = generateToken();
    const days = this.config.get('INVITATION_TTL_DAYS', { infer: true });
    await tx.invitation.updateMany({
      where: { userId, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.invitation.create({
      data: {
        userId,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
        createdById,
      },
    });
    return token;
  }

  async send(
    user: { email: string; firstName: string },
    schoolName: string,
    token: string,
  ): Promise<void> {
    const base = this.config.get('FRONTEND_URL', { infer: true });
    const days = this.config.get('INVITATION_TTL_DAYS', { infer: true });
    const url = `${base}/auth/accept-invitation?token=${encodeURIComponent(token)}`;
    await this.mail.send({
      to: user.email,
      subject: `You're invited to ${schoolName}`,
      text: [
        `Hello ${user.firstName},`,
        '',
        `An account has been created for you at ${schoolName}.`,
        'Open the link below to set your password and sign in:',
        '',
        url,
        '',
        `This link expires in ${days} days and can be used once.`,
        'If you were not expecting this email, you can ignore it.',
      ].join('\n'),
    });
  }

  /** The pending invitation for a token, or null when unknown, used, revoked or expired. */
  async findValid(token: string) {
    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: { include: { school: true } } },
    });
    if (
      !invitation ||
      invitation.acceptedAt ||
      invitation.revokedAt ||
      invitation.expiresAt <= new Date() ||
      invitation.user.status !== 'INVITED'
    ) {
      return null;
    }
    return invitation;
  }
}
