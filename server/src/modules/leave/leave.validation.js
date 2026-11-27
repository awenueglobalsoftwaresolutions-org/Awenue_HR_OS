import { z } from 'zod';
import { dateStr } from '../../shared/validation/dates.js';

const optText = (max) => z.string().trim().max(max).nullable().optional().transform((v) => (v === undefined ? undefined : v || null));
const flag = z.enum(['true', 'false']).optional().transform((v) => (v === undefined ? undefined : v === 'true'));
const paging = { page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(200).default(20) };

export const leaveTypeSchema = z.object({
  name: z.string().trim().min(1, 'Required').max(60),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{1,10}$/, 'Use 1-10 letters, digits, - or _'),
  defaultDays: z.number().min(0).max(365),
  isPaid: z.boolean().default(true),
  isActive: z.boolean().default(true),
});
export const updateLeaveTypeSchema = leaveTypeSchema.partial();
export const typeListQuery = z.object({ ...paging, q: z.string().trim().optional(), active: flag });

export const holidaySchema = z.object({
  name: z.string().trim().min(1, 'Required').max(100),
  date: dateStr,
  isOptional: z.boolean().default(false),
});
export const updateHolidaySchema = holidaySchema.partial();
export const holidayQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() });

export const applySchema = z.object({
  leaveTypeId: z.string().min(1, 'Select a leave type'),
  startDate: dateStr,
  endDate: dateStr,
  halfDay: z.boolean().default(false),
  reason: optText(500),
});
export const calculateQuery = z.object({ startDate: dateStr, endDate: dateStr, halfDay: flag });

export const decisionSchema = z.object({ note: z.string().trim().max(500).optional() });

export const requestListQuery = z.object({
  ...paging,
  scope: z.enum(['mine', 'team', 'all']).default('mine'),
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).optional(),
  leaveTypeId: z.string().optional(),
  from: dateStr.optional(),
  to: dateStr.optional(),
  q: z.string().trim().optional(),
});

export const myBalancesQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() });
export const balancesQuery = z.object({ ...paging, year: z.coerce.number().int().min(2000).max(2100).optional(), q: z.string().trim().optional() });
export const adjustSchema = z.object({ allocated: z.number().min(0).max(365) });
