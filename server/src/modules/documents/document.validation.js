import { z } from 'zod';
import { dateStr } from '../../shared/validation/dates.js';
import { CATEGORIES } from './document.logic.js';

const paging = { page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) };
const emptyToNull = z.string().trim().optional().transform((v) => v || null);

export const listQuery = z.object({
  ...paging,
  scope: z.enum(['company', 'employee', 'classified', 'personal', 'all']).default('company'),
  employeeId: emptyToNull,
  category: z.enum(CATEGORIES).optional(),
  q: z.string().trim().optional(),
  expiringSoon: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
});

// Metadata travels in the query string; the file itself is the raw request body.
export const uploadQuery = z.object({
  fileName: z.string().trim().min(1, 'File name is required').max(200),
  title: z.string().trim().max(150).optional().transform((v) => v || null),
  category: z.enum(CATEGORIES).default('OTHER'),
  employeeId: emptyToNull,
  expiresOn: dateStr.optional(),
  classified: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
  folderId: emptyToNull,
});

const space = z.enum(['COMPANY', 'EMPLOYEE', 'CLASSIFIED']);
const folderName = z.string().trim().min(1, 'Folder name is required').max(80)
  .refine((v) => !/[\\/]/.test(v), 'Folder names cannot contain / or \\');
export const browseQuery = z.object({ space, employeeId: emptyToNull, folderId: emptyToNull });
export const foldersQuery = z.object({ space, employeeId: emptyToNull });
export const folderCreate = z.object({ name: folderName, space, employeeId: emptyToNull, parentId: emptyToNull });
export const folderUpdate = z.object({
  name: folderName.optional(),
  parentId: z.string().min(1).nullable().optional(),
}).refine((d) => d.name !== undefined || d.parentId !== undefined, 'Nothing to change');
export const documentUpdate = z.object({
  title: z.string().trim().min(1, 'Title is required').max(150).optional(),
  folderId: z.string().min(1).nullable().optional(),
}).refine((d) => d.title !== undefined || d.folderId !== undefined, 'Nothing to change');
