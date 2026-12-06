import { HttpException } from '@nestjs/common';
import { LOCKOUT_MS, LoginAttempts, MAX_FAILED_LOGINS } from './login-attempts';

describe('LoginAttempts', () => {
  const email = 'a@example.com';

  it('locks after the maximum failures and unlocks after the lockout', () => {
    const attempts = new LoginAttempts();
    const t0 = 1_000_000;
    for (let i = 0; i < MAX_FAILED_LOGINS - 1; i++) attempts.recordFailure(email, t0 + i);
    expect(() => attempts.assertNotLocked(email, t0 + 10)).not.toThrow();
    attempts.recordFailure(email, t0 + 10);
    expect(() => attempts.assertNotLocked(email, t0 + 11)).toThrow(HttpException);
    expect(() => attempts.assertNotLocked(email, t0 + 10 + LOCKOUT_MS)).not.toThrow();
  });

  it('forgets failures older than the window', () => {
    const attempts = new LoginAttempts();
    for (let i = 0; i < MAX_FAILED_LOGINS - 1; i++) attempts.recordFailure(email, i);
    attempts.recordFailure(email, LOCKOUT_MS + 100);
    expect(() => attempts.assertNotLocked(email, LOCKOUT_MS + 101)).not.toThrow();
  });

  it('a successful sign-in clears the count', () => {
    const attempts = new LoginAttempts();
    for (let i = 0; i < MAX_FAILED_LOGINS - 1; i++) attempts.recordFailure(email, i);
    attempts.clear(email);
    attempts.recordFailure(email, 10);
    expect(() => attempts.assertNotLocked(email, 11)).not.toThrow();
  });
});
