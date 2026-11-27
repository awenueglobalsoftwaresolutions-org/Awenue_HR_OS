import { z } from 'zod';
import { dateStr } from '../../shared/validation/dates.js';

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24-hour)');
const paging = { page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(200).default(20) };

const shiftBase = z.object({
  name: z.string().trim().min(1, 'Required').max(60),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{1,10}$/, 'Use 1-10 letters, digits, - or _'),
  startTime: hhmm,
  endTime: hhmm,
  breakMinutes: z.number().int().min(0).max(240).default(0),
  graceMinutes: z.number().int().min(0).max(120).default(10),
  isActive: z.boolean().default(true),
});
export const shiftSchema = shiftBase.refine((d) => d.startTime !== d.endTime, { message: 'Start and end times must differ', path: ['endTime'] });
export const updateShiftSchema = shiftBase.partial();
export const shiftListQuery = z.object({ includeInactive: z.enum(['true', 'false']).optional().transform((v) => v === 'true') });

export const rosterQuery = z.object({
  from: dateStr,
  to: dateStr,
  departmentId: z.string().optional(),
  q: z.string().trim().optional(),
  ...paging,
});
export const assignSchema = z.object({
  employeeIds: z.array(z.string().min(1)).min(1, 'Select at least one employee').max(200),
  shiftId: z.string().min(1).nullable(), // null = week off
  from: dateStr,
  to: dateStr,
  onlyWorkingDays: z.boolean().default(true),
});
export const myRangeQuery = z.object({ from: dateStr, to: dateStr });
