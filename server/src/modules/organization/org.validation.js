import { z } from 'zod';

// Optional text: '' -> null, undefined stays undefined (so PATCH never wipes untouched fields).
const optText = (max) =>
  z.string().trim().max(max).nullable().optional()
    .transform((v) => (v === undefined ? undefined : v || null));
const name = (max = 100) => z.string().trim().min(1, 'Required').max(max);

export const departmentSchema = z.object({
  name: name(),
  code: optText(20),
  parentId: z.string().min(1).nullable().optional(),
});
export const designationSchema = z.object({
  title: name(),
  level: z.number().int().min(0).max(100).nullable().optional(),
});
export const locationSchema = z.object({
  name: name(),
  address: optText(250),
  city: optText(100),
  country: optText(100),
});
export const teamSchema = z.object({
  name: name(),
  departmentId: z.string().min(1, 'Department is required'),
});

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(20),
  q: z.string().trim().optional(),
  departmentId: z.string().optional(),
  parentId: z.string().optional(),
});

// Structure edits: null means "top level" (no parent) or "no manager".
export const moveDepartmentSchema = z.object({ parentId: z.string().min(1).nullable() });
export const setManagerSchema = z.object({ managerId: z.string().min(1).nullable() });
