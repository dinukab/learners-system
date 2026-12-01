import { Injectable } from '@nestjs/common';
import {
  AuthenticationStorage,
  type EmailTokenPurpose,
  type EmailTokenRecord,
  type EmailTokenStore,
  type SessionRecord,
  type SessionStore,
} from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { authUserInclude, toAuthUser } from './auth-user';

/** Outstanding email tokens kept per user and purpose (anyone can request resets). */
const MAX_EMAIL_TOKENS_PER_USER = 5;

/**
 * Keeps @nestjs/authentication's sessions and password-reset tokens in
 * PostgreSQL, so sign-ins survive restarts and work across instances.
 */
@Injectable()
export class PrismaAuthStore implements SessionStore, EmailTokenStore {
  constructor(
    private readonly prisma: PrismaService,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ sessions: this, emailTokens: this });
  }

  // ── Sessions ───────────────────────────────────────────────────────────────

  async getSession(id: string): Promise<SessionRecord | undefined> {
    const row = await this.prisma.session.findUnique({
      where: { id },
      include: { user: { include: authUserInclude } },
    });
    if (!row) return undefined;
    return {
      ...toSessionRecord(row),
      extra: { user: row.user ? toAuthUser(row.user) : null },
    };
  }

  async createSession(record: SessionRecord): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.session.deleteMany({
        where: { userId: record.userId, expiresAt: { lte: record.createdAt } },
      }),
      this.prisma.session.create({
        data: {
          id: record.id,
          userId: record.userId,
          createdAt: record.createdAt,
          expiresAt: record.expiresAt,
          lastActiveAt: record.lastActiveAt,
          mfa: record.mfa ?? null,
          metadata: (record.metadata as Prisma.InputJsonValue) ?? Prisma.DbNull,
        },
      }),
    ]);
  }

  async touchSession(id: string, lastActiveAt: Date): Promise<void> {
    // Conditional: never resurrects a deleted session, only moves forward.
    await this.prisma.session.updateMany({
      where: { id, lastActiveAt: { lt: lastActiveAt } },
      data: { lastActiveAt },
    });
  }

  async deleteSession(id: string): Promise<boolean> {
    const { count } = await this.prisma.session.deleteMany({ where: { id } });
    return count > 0;
  }

  async listUserSessions(userId: string): Promise<SessionRecord[]> {
    const rows = await this.prisma.session.findMany({ where: { userId } });
    return rows.map(toSessionRecord);
  }

  async deleteUserSessions(userId: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { userId } });
  }

  // ── Email tokens (password reset) ──────────────────────────────────────────

  async saveEmailToken(record: EmailTokenRecord): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.emailToken.deleteMany({
        where: { expiresAt: { lte: record.createdAt } },
      });
      await tx.emailToken.create({
        data: {
          id: record.id,
          purpose: record.purpose,
          userId: record.userId,
          email: record.email,
          fingerprint: record.fingerprint ?? null,
          createdAt: record.createdAt,
          expiresAt: record.expiresAt,
        },
      });
      // Cap per user and purpose: drop those that expire first.
      const extra = await tx.emailToken.findMany({
        where: { userId: record.userId, purpose: record.purpose },
        orderBy: { expiresAt: 'desc' },
        skip: MAX_EMAIL_TOKENS_PER_USER,
        select: { id: true },
      });
      if (extra.length > 0) {
        await tx.emailToken.deleteMany({
          where: { id: { in: extra.map((t) => t.id) } },
        });
      }
    });
  }

  async consumeEmailToken(
    id: string,
    purpose: EmailTokenPurpose,
  ): Promise<EmailTokenRecord | undefined> {
    // One atomic get-and-delete: of concurrent calls, exactly one gets the row.
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        purpose: string;
        user_id: string;
        email: string;
        fingerprint: string | null;
        created_at: Date;
        expires_at: Date;
      }[]
    >`DELETE FROM email_tokens WHERE id = ${id} AND purpose = ${purpose} RETURNING *`;
    const row = rows[0];
    if (!row) return undefined;
    return {
      id: row.id,
      purpose: row.purpose as EmailTokenPurpose,
      userId: row.user_id,
      email: row.email,
      ...(row.fingerprint ? { fingerprint: row.fingerprint } : {}),
      createdAt: row.created_at,
      expiresAt: row.expires_at,
    };
  }

  async deleteUserEmailTokens(
    userId: string,
    purpose: EmailTokenPurpose,
  ): Promise<void> {
    await this.prisma.emailToken.deleteMany({ where: { userId, purpose } });
  }
}

function toSessionRecord(row: {
  id: string;
  userId: string;
  createdAt: Date;
  expiresAt: Date;
  lastActiveAt: Date;
  mfa: string | null;
  metadata: Prisma.JsonValue;
}): SessionRecord {
  return {
    id: row.id,
    userId: row.userId,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    lastActiveAt: row.lastActiveAt,
    ...(row.mfa ? { mfa: row.mfa as SessionRecord['mfa'] } : {}),
    ...(row.metadata && typeof row.metadata === 'object'
      ? { metadata: row.metadata as Record<string, unknown> }
      : {}),
  };
}
