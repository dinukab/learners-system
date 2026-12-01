import { PermissionPolicy } from './permission.policy';
import type { AuthUser } from '../auth/auth-user';

const user = (overrides: Partial<AuthUser> = {}): AuthUser => ({
  id: 'u1',
  schoolId: 's1',
  email: 'a@example.com',
  firstName: 'A',
  lastName: 'B',
  status: 'ACTIVE',
  roles: ['receptionist'],
  permissions: ['learner.read', 'booking.manage'],
  isSuperAdmin: false,
  ...overrides,
});

describe('PermissionPolicy', () => {
  const policy = new PermissionPolicy();

  it('allows a permission the user holds', () => {
    expect(policy.has(user(), 'learner.read')).toBe(true);
  });

  it('denies a permission the user lacks', () => {
    expect(policy.has(user(), 'payment.refund')).toBe(false);
  });

  it('denies guests', () => {
    expect(policy.has(null, 'learner.read')).toBe(false);
    expect(policy.hasAny(null, ['learner.read'])).toBe(false);
  });

  it('hasAny passes when one permission matches', () => {
    expect(policy.hasAny(user(), ['payment.refund', 'booking.manage'])).toBe(true);
    expect(policy.hasAny(user(), ['payment.refund', 'audit.read'])).toBe(false);
  });

  it('lets Super Admins through every ability via before()', () => {
    expect(policy.before(user({ isSuperAdmin: true, permissions: [] }))).toBe(true);
    expect(policy.before(user())).toBeUndefined();
    expect(policy.before(null)).toBeUndefined();
  });
});
