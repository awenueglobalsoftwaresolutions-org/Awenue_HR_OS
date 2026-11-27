import { z } from 'zod';

const perms = z.array(z.string().min(1).max(60)).max(200).transform((a) => [...new Set(a)]);
export const roleSchema = z.object({
  name: z.string().trim().min(1, 'Required').max(50),
  description: z.string().trim().max(200).nullable().optional().transform((v) => (v === undefined ? undefined : v || null)),
  permissions: perms,
});
export const updateRoleSchema = roleSchema.partial();

export const userUpdateSchema = z.object({ roleId: z.string().min(1).optional(), isActive: z.boolean().optional() })
  .refine((d) => d.roleId !== undefined || d.isActive !== undefined, 'Nothing to update');
export const resetPasswordSchema = z.object({ password: z.string().min(10, 'Password must be at least 10 characters').max(100) });
export const userListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(20),
  q: z.string().trim().optional(),
  roleId: z.string().optional(),
  status: z.enum(['active', 'inactive']).optional(),
});
