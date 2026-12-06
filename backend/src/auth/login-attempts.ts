import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MS = 15 * 60 * 1000;
const MAX_TRACKED = 10_000;

type Entry = { failures: number[]; lockedUntil: number };

/**
 * Per-email brake on password guessing, on top of the per-IP rate limit:
 * 5 wrong passwords within 15 minutes lock that email for 15 minutes.
 * Unknown emails are tracked the same way, so a lock reveals nothing about
 * which accounts exist. Kept in memory: one API instance; a restart clears it.
 */
@Injectable()
export class LoginAttempts {
  private readonly entries = new Map<string, Entry>();

  assertNotLocked(email: string, now = Date.now()) {
    const entry = this.entries.get(email);
    if (entry && entry.lockedUntil > now) {
      const minutes = Math.ceil((entry.lockedUntil - now) / 60_000);
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: `Too many failed sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
          code: 'LOGIN_LOCKED',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  recordFailure(email: string, now = Date.now()) {
    if (this.entries.size >= MAX_TRACKED) this.prune(now);
    const entry = this.entries.get(email) ?? { failures: [], lockedUntil: 0 };
    entry.failures = entry.failures.filter((t) => now - t < LOCKOUT_MS);
    entry.failures.push(now);
    if (entry.failures.length >= MAX_FAILED_LOGINS) {
      entry.lockedUntil = now + LOCKOUT_MS;
      entry.failures = [];
    }
    this.entries.set(email, entry);
  }

  clear(email: string) {
    this.entries.delete(email);
  }

  private prune(now: number) {
    for (const [key, entry] of this.entries) {
      if (entry.lockedUntil <= now && entry.failures.every((t) => now - t >= LOCKOUT_MS)) {
        this.entries.delete(key);
      }
    }
    // Still full (an attack spraying emails): drop the oldest half.
    if (this.entries.size >= MAX_TRACKED) {
      let n = Math.floor(this.entries.size / 2);
      for (const key of this.entries.keys()) {
        if (n-- <= 0) break;
        this.entries.delete(key);
      }
    }
  }
}
