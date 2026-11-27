import { z } from 'zod';
import { dateStr } from '../../shared/validation/dates.js';

const paging = { page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) };
const AUDIENCES = ['ALL', 'DEPARTMENT', 'LOCATION', 'TEAM'];

// Plain object (no refine) so the update schema can be derived with .partial().
const announcementBase = z.object({
  title: z.string().trim().min(1, 'Required').max(150),
  body: z.string().trim().min(1, 'Required').max(5000),
  audience: z.enum(AUDIENCES).default('ALL'),
  audienceId: z.string().min(1).nullable().optional(),
  publish: z.boolean().default(false),                       // publish now
  publishAt: z.string().datetime().nullable().optional()     // or schedule for a future time
    .transform((v) => (v === undefined ? undefined : v ? new Date(v) : null)),
  expiresOn: dateStr.nullable().optional(),                  // visible through the end of this day
  requiresAck: z.boolean().default(false),
  pinned: z.boolean().default(false),
});
export const announcementSchema = announcementBase.refine((d) => d.audience === 'ALL' || !!d.audienceId, {
  message: 'Choose which department, location or team should see this', path: ['audienceId'],
});
export const updateAnnouncementSchema = announcementBase.partial();
export const feedQuery = z.object({ ...paging, unreadOnly: z.enum(['true', 'false']).optional().transform((v) => v === 'true') });
export const manageQuery = z.object({ ...paging, status: z.enum(['draft', 'scheduled', 'published', 'expired']).optional() });
