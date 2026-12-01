import { createHash, randomBytes } from 'node:crypto';

/** A 256-bit URL-safe random token (sent by email, never stored). */
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

/** What we store instead of the token. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase().normalize('NFC');
}
