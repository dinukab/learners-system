import { z } from 'zod';
import { ALL_PERMISSIONS } from './permissions';

const permissionKey = z.enum(ALL_PERMISSIONS as [string, ...string[]]);

export const createRoleSchema = z.object({
  key: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .regex(/^[a-z][a-z0-9_]*$/, 'Use lowercase letters, numbers and underscores'),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional(),
  permissions: z.array(permissionKey).max(ALL_PERMISSIONS.length).default([]),
});
export type CreateRole = z.infer<typeof createRoleSchema>;

export const updateRoleSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().max(300),
    permissions: z.array(permissionKey).max(ALL_PERMISSIONS.length),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateRole = z.infer<typeof updateRoleSchema>;
