import { z } from 'zod';
import { dateStr } from '../../shared/validation/dates.js';

export const CATEGORIES = ['DOCUMENTS', 'ACCESS', 'EQUIPMENT', 'TRAINING', 'ADMIN', 'OTHER'];
export const OWNERS = ['HR', 'MANAGER', 'EMPLOYEE'];
const paging = { page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(200).default(20) };
const optText = (max) => z.string().trim().max(max).nullable().optional().transform((v) => (v === undefined ? undefined : v || null));

const taskSchema = z.object({
  title: z.string().trim().min(1, 'Required').max(150),
  description: optText(500),
  category: z.enum(CATEGORIES),
  ownerRole: z.enum(OWNERS),
  dueDays: z.number().int().min(-60, 'At most 60 days before joining').max(365, 'At most 365 days after joining'),
});
const templateBase = z.object({
  name: z.string().trim().min(1, 'Required').max(100),
  description: optText(300),
  isActive: z.boolean().default(true),
  tasks: z.array(taskSchema).min(1, 'Add at least one task').max(100),
});
export const templateSchema = templateBase;
export const updateTemplateSchema = templateBase.partial();

export const startSchema = z.object({ employeeId: z.string().min(1, 'Select an employee'), templateId: z.string().min(1, 'Select a template') });
export const planQuery = z.object({
  ...paging,
  status: z.enum(['IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional(),
  q: z.string().trim().optional(),
});
export const mineQuery = z.object({ scope: z.enum(['open', 'all']).default('open') });
export const itemUpdateSchema = z.object({
  status: z.enum(['PENDING', 'DONE', 'SKIPPED']).optional(),
  note: optText(300),
  ownerUserId: z.string().min(1).nullable().optional(),   // HR only
  dueDate: dateStr.optional(),                             // HR only
}).refine((d) => [d.status, d.note, d.ownerUserId, d.dueDate].some((v) => v !== undefined), 'Nothing to update');
