import { z } from 'zod';
import { dateStr } from '../../shared/validation/dates.js';

export const CATEGORIES = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN', 'CONSULTANT'];

const optText = (max) =>
  z.string().trim().max(max).nullable().optional()
    .transform((v) => (v === undefined ? undefined : v || null));
const name = (max) => z.string().trim().min(1, 'Required').max(max);
const id = z.string().min(1).nullable().optional();

const dob = dateStr.refine((d) => d < new Date(), 'Must be in the past').nullable().optional();
const joining = dateStr.refine((d) => d.getTime() < Date.now() + 366 * 864e5, 'Joining date is too far in the future');

export const accountSchema = z.object({
  roleId: z.string().min(1, 'Role is required'),
  password: z.string().min(10, 'Password must be at least 10 characters').max(100),
});

export const createEmployeeSchema = z.object({
  firstName: name(60),
  lastName: name(60),
  workEmail: z.string().trim().toLowerCase().email().max(150),
  phone: optText(30),
  dateOfBirth: dob,
  gender: optText(20),
  address: optText(300),
  category: z.enum(CATEGORIES),
  joiningDate: joining,
  departmentId: id,
  designationId: id,
  teamId: id,
  locationId: id,
  managerId: id,
  account: accountSchema.optional(),
});

export const updateEmployeeSchema = createEmployeeSchema.omit({ account: true }).partial();

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(20),
  q: z.string().trim().optional(),
  departmentId: z.string().optional(),
  designationId: z.string().optional(),
  teamId: z.string().optional(),
  locationId: z.string().optional(),
  managerId: z.string().optional(),
  category: z.enum(CATEGORIES).optional(),
  status: z.enum(['active', 'inactive']).optional(),
});
