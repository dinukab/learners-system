import type { Prisma, UserStatus } from '../generated/prisma/client';
import { ROLE_KEYS, type PermissionKey } from '../rbac/permissions';

/** The signed-in user, loaded fresh on every request (roles never come from the cookie). */
export interface AuthUser {
  id: string;
  schoolId: string;
  /** Null for a learner who signs in only with a WhatsApp portal link. */
  email: string | null;
  firstName: string;
  lastName: string;
  status: UserStatus;
  roles: string[];
  permissions: PermissionKey[];
  isSuperAdmin: boolean;
}

/** Prisma `include` that loads what `toAuthUser` needs in the same query. */
export const authUserInclude = {
  roles: {
    include: {
      role: {
        include: { permissions: { include: { permission: true } } },
      },
    },
  },
} satisfies Prisma.UserInclude;

export type UserWithRoles = Prisma.UserGetPayload<{
  include: typeof authUserInclude;
}>;

export function toAuthUser(user: UserWithRoles): AuthUser {
  const roles = user.roles.map((ur) => ur.role.key);
  const permissions = new Set<PermissionKey>();
  for (const ur of user.roles) {
    for (const rp of ur.role.permissions) {
      permissions.add(rp.permission.key as PermissionKey);
    }
  }
  return {
    id: user.id,
    schoolId: user.schoolId,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    status: user.status,
    roles,
    permissions: [...permissions].sort(),
    isSuperAdmin: roles.includes(ROLE_KEYS.SUPER_ADMIN),
  };
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
    /** The session store reads the user with the session (one query per request). */
    sessionExtra: { user: AuthUser | null };
  }
}
