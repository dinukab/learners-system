import { Can } from '@nestjs/authorization';
import { PermissionPolicy } from './permission.policy';
import type { PermissionKey } from './permissions';

/** Route needs this permission (403 otherwise). Enforced by the global authorization guard. */
export const RequirePermission = (permission: PermissionKey) =>
  Can(PermissionPolicy, 'has', () => [permission]);

/** Route needs at least one of these permissions. */
export const RequireAnyPermission = (...permissions: PermissionKey[]) =>
  Can(PermissionPolicy, 'hasAny', () => [permissions]);
