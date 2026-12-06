import { z } from 'zod';
import { paginationSchema } from '../common/pagination';
import { newPasswordSchema } from '../auth/auth.schemas';

const name = z.string().trim().min(1).max(80);
const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{7,20}$/, 'Enter a valid phone number');

export const inviteUserSchema = z.object({
  email: z.email().max(254),
  firstName: name,
  lastName: name,
  phone: phone.optional(),
  roles: z.array(z.string().min(1).max(50)).min(1, 'Choose at least one role').max(10),
  /**
   * Set: the account is created ready to use with this password (no email sent).
   * Left out: an invitation email lets them choose their own.
   */
  password: newPasswordSchema.optional(),
});
export type InviteUser = z.infer<typeof inviteUserSchema>;

export const setPasswordSchema = z.object({ password: newPasswordSchema });

export const updateUserSchema = z
  .object({
    firstName: name,
    lastName: name,
    phone: phone.nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateUser = z.infer<typeof updateUserSchema>;

export const setRolesSchema = z.object({
  roles: z.array(z.string().min(1).max(50)).min(1, 'Choose at least one role').max(10),
});

export const listUsersSchema = paginationSchema.extend({
  search: z.string().trim().max(100).optional(),
  status: z.enum(['INVITED', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED']).optional(),
  role: z.string().max(50).optional(),
  /** staff (default): everyone without the learner role. */
  kind: z.enum(['staff', 'learner', 'all']).default('staff'),
  sort: z.enum(['name', 'email', 'createdAt', 'lastLoginAt']).default('name'),
  order: z.enum(['asc', 'desc']).default('asc'),
});
export type ListUsers = z.infer<typeof listUsersSchema>;
