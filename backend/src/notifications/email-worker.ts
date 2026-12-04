import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { MailError } from '@nestjs/mail';
import { MailService } from '../mail/mail.service';
import type { Env } from '../config/env';

/** Minutes to wait after the 1st, 2nd, 3rd… failed attempt. */
export const RETRY_MINUTES = [1, 5, 30, 120];
export const MAX_ATTEMPTS = RETRY_MINUTES.length + 1;
/** A claimed email that hasn't finished in this time is tried again (a crashed worker). */
const LEASE_MINUTES = 10;
const BATCH = 20;

/**
 * Sends queued emails. Each run claims a batch with SKIP LOCKED, so several
 * API instances can run it without sending an email twice.
 */
@Injectable()
export class EmailWorker {
  private readonly logger = new Logger(EmailWorker.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Interval(30_000)
  async tick() {
    if (!this.config.get('JOBS_ENABLED', { infer: true }) || this.running) return;
    this.running = true;
    try {
      await this.processDue();
    } catch (error) {
      this.logger.error('Email run failed', error instanceof Error ? error.stack : error);
    } finally {
      this.running = false;
    }
  }

  async processDue(): Promise<{ sent: number; failed: number; retrying: number }> {
    const claimed = await this.prisma.$queryRaw<{ id: string; to: string; subject: string; text: string; attempts: number }[]>`
      UPDATE email_deliveries
      SET attempts = attempts + 1,
          next_attempt_at = now() + make_interval(mins => ${LEASE_MINUTES})
      WHERE id IN (
        SELECT id FROM email_deliveries
        WHERE status = 'PENDING' AND next_attempt_at <= now()
        ORDER BY next_attempt_at
        LIMIT ${BATCH}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id, "to", subject, text, attempts`;

    const result = { sent: 0, failed: 0, retrying: 0 };
    for (const email of claimed) {
      try {
        await this.mail.send({ to: email.to, subject: email.subject, text: email.text }, { retry: false });
        await this.prisma.emailDelivery.update({
          where: { id: email.id },
          data: { status: 'SENT', sentAt: new Date(), lastError: null },
        });
        result.sent++;
      } catch (error) {
        const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
        // A permanent error (bad address, 5xx rejection) never succeeds on retry.
        const permanent = error instanceof MailError && error.permanent;
        const giveUp = permanent || email.attempts >= MAX_ATTEMPTS;
        await this.prisma.emailDelivery.update({
          where: { id: email.id },
          data: giveUp
            ? { status: 'FAILED', lastError: message }
            : {
                lastError: message,
                nextAttemptAt: new Date(Date.now() + RETRY_MINUTES[email.attempts - 1] * 60_000),
              },
        });
        if (giveUp) {
          result.failed++;
          this.logger.warn(`Gave up on email ${email.id} after ${email.attempts} attempts: ${message}`);
        } else {
          result.retrying++;
        }
      }
    }
    return result;
  }
}
