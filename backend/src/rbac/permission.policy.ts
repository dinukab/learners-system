import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user';
import type { PermissionKey } from './permissions';

/**
 * Permission checks for routes and services. Super Admins pass every check;
 * everyone else needs the permission through one of their roles.
 * Resource-level rules (an instructor's own lessons, a learner's own
 * records) live in each feature's policy and service.
 */
@Policy()
export class PermissionPolicy implements PolicyBefore<AuthUser> {
  before(user: AuthUser | null) {
    if (user?.isSuperAdmin) return true;
  }

  has(user: AuthUser | null, permission: PermissionKey) {
    return !!user && user.permissions.includes(permission);
  }

  hasAny(user: AuthUser | null, permissions: PermissionKey[]) {
    return !!user && permissions.some((p) => user.permissions.includes(p));
  }
}
