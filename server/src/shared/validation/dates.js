import { z } from 'zod';

// 'YYYY-MM-DD' -> Date at UTC midnight. Shared by every module that accepts calendar dates.
export const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Invalid date')
  .transform((s) => new Date(`${s}T00:00:00.000Z`));
