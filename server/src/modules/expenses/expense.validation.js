import { z } from 'zod';
import { dateStr } from '../../shared/validation/dates.js';
import { MAX_MINOR_UNITS } from './expense.logic.js';

const paging = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};
const optionalText = (max) => z.string().trim().max(max).nullable().optional()
  .transform((value) => (value === undefined ? undefined : value || null));
const title = z.string().trim().min(1, 'Title is required').max(150);

export const categorySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80),
  maxAmountMinor: z.number().int().min(1).max(MAX_MINOR_UNITS).nullable().optional(),
  requiresReceipt: z.boolean().default(true),
  isActive: z.boolean().default(true),
});
export const updateCategorySchema = categorySchema.partial()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');

export const claimQuery = z.object({
  ...paging,
  scope: z.enum(['mine', 'team', 'all']).default('mine'),
  status: z.enum(['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'PAID', 'CANCELLED']).optional(),
});
export const claimCreateSchema = z.object({ title });
export const claimUpdateSchema = z.object({ title }).strict();
export const expenseCreateSchema = z.object({
  categoryId: z.string().min(1, 'Select a category'),
  expenseDate: dateStr,
  description: z.string().trim().min(1, 'Description is required').max(250),
  amountMinor: z.number().int().min(1).max(MAX_MINOR_UNITS),
});
export const expenseUpdateSchema = expenseCreateSchema.partial().strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');
export const approvalSchema = z.object({ note: optionalText(500) });
export const rejectionSchema = z.object({
  note: z.string().trim().min(3, 'A reason is required').max(500),
});
export const paymentSchema = z.object({
  paymentRef: z.string().trim().min(1, 'Payment reference is required').max(120),
});
export const receiptQuery = z.object({
  fileName: z.string().trim().min(1, 'File name is required').max(200),
});
