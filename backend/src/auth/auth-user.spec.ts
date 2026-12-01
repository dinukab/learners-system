import { toAuthUser, type UserWithRoles } from './auth-user';

function role(key: string, permissions: string[]) {
  return {
    role: {
      key,
      permissions: permissions.map((p) => ({ permission: { key: p } })),
    },
  };
}

const base = {
  id: 'u1',
  schoolId: 's1',
  email: 'a@example.com',
  firstName: 'A',
  lastName: 'B',
  status: 'ACTIVE',
} as const;

describe('toAuthUser', () => {
  it('merges permissions from every role without duplicates', () => {
    const user = toAuthUser({
      ...base,
      roles: [
        role('receptionist', ['learner.read', 'booking.manage']),
        role('accountant', ['learner.read', 'payment.create']),
      ],
    } as unknown as UserWithRoles);
    expect(user.roles).toEqual(['receptionist', 'accountant']);
    expect(user.permissions).toEqual(['booking.manage', 'learner.read', 'payment.create']);
    expect(user.isSuperAdmin).toBe(false);
  });

  it('flags Super Admins', () => {
    const user = toAuthUser({
      ...base,
      roles: [role('super_admin', [])],
    } as unknown as UserWithRoles);
    expect(user.isSuperAdmin).toBe(true);
  });
});
