import { z } from 'zod';
import { dateStr } from '../../shared/validation/dates.js';

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24-hour)');
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM');
const paging = { page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(200).default(20) };

export const checkSchema = z.object({ note: z.string().trim().max(200).optional() });

export const myMonthQuery = z.object({ month: month.optional() });
export const dayQuery = z.object({ date: dateStr.optional(), ...paging, q: z.string().trim().optional(), status: z.enum(['present', 'absent', 'halfDay', 'missing']).optional() });
export const reportQuery = z.object({ month: month, ...paging, q: z.string().trim().optional(), departmentId: z.string().optional() });

// HR manual entry: either a time pair (local HH:MM on the given date) or a status for the day.
export const manualSchema = z.object({
  employeeId: z.string().min(1),
  date: dateStr,
  checkIn: hhmm.nullable().optional(),
  checkOut: hhmm.nullable().optional(),
  status: z.enum(['PRESENT', 'HALF_DAY', 'ABSENT', 'LEAVE']).optional(),
  note: z.string().trim().min(3, 'A reason is required for manual entries').max(200),
}).refine((d) => d.status || d.checkIn, 'Provide a status or a check-in time');

export const correctionSchema = z.object({
  date: dateStr,
  requestedCheckIn: hhmm.nullable().optional(),
  requestedCheckOut: hhmm.nullable().optional(),
  reason: z.string().trim().min(5, 'Please explain the correction').max(500),
}).refine((d) => d.requestedCheckIn || d.requestedCheckOut, 'Provide a check-in or check-out time');

export const correctionListQuery = z.object({ ...paging, scope: z.enum(['mine', 'team', 'all']).default('mine'), status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional() });
export const decisionSchema = z.object({ note: z.string().trim().max(300).optional() });
