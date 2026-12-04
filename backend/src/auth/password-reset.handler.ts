import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  PasswordResetHandler,
  type PasswordResetAccount,
  type PasswordResetLink,
} from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';

/**
 * Connects @nestjs/authentication's password reset (FR-USER-04) to our users
 * table and mailer. Only ACTIVE accounts can reset: suspended or
 * deactivated users must contact the school, and invited users use their
 * invitation link.
 */
@Injectable()
export class AppPasswordResetHandler extends PasswordResetHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerHandler('passwordReset', this);
  }

  async findUser(email: string): Promise<PasswordResetAccount | null> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, passwordHash: true, status: true },
    });
    if (!user?.email || user.status !== 'ACTIVE') return null;
    return { id: user.id, email: user.email, passwordHash: user.passwordHash };
  }

  async send(link: PasswordResetLink): Promise<void> {
    const minutes = Math.round((link.expiresAt.getTime() - Date.now()) / 60000);
    await this.mail.send({
      to: link.email,
      subject: 'Reset your password',
      text: [
        'We received a request to reset your password.',
        'Open the link below to choose a new one:',
        '',
        link.url,
        '',
        `This link expires in about ${minutes} minutes and can be used once.`,
        'If you did not ask for this, you can ignore this email. Your password stays the same.',
      ].join('\n'),
    });
  }

  async updatePassword(userId: string, passwordHash: string): Promise<void> {
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash } });
  }
}
