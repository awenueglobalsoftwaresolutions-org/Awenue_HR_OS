import { z } from 'zod';

const optText = (max) => z.string().trim().max(max).nullable().optional().transform((v) => v || null);
const optEmail = z.union([z.literal(''), z.string().trim().toLowerCase().email().max(150)]).nullable().optional().transform((v) => v || null);
const validTimezone = (tz) => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; } };

export const settingsSchema = z.object({
  company: z.object({
    name: z.string().trim().min(1, 'Company name is required').max(150),
    legalName: optText(200), email: optEmail, phone: optText(30), website: optText(200), address: optText(300), country: optText(100),
  }),
  workweek: z.object({
    workingDays: z.array(z.number().int().min(0).max(6)).min(1, 'Select at least one working day')
      .transform((d) => [...new Set(d)].sort((a, b) => a - b)),
    standardDailyHours: z.number().min(1).max(24),
  }),
  general: z.object({
    timezone: z.string().refine(validTimezone, 'Unknown timezone'),
    fiscalYearStartMonth: z.number().int().min(1).max(12),
    employeeIdPrefix: z.string().trim().regex(/^[A-Za-z0-9-]{1,10}$/, 'Use 1-10 letters, digits or hyphens').transform((v) => v.toUpperCase()),
  }),
});
