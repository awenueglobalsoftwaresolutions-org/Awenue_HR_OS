import { z } from 'zod';
import { dateStr } from '../../shared/validation/dates.js';
import { STAGES } from './recruitment.logic.js';

const paging = { page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(200).default(20) };
const CATEGORIES = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN', 'CONSULTANT'];
const refId = z.string().min(1).nullable().optional();
const optText = (max) => z.string().trim().max(max).nullable().optional().transform((v) => (v === undefined ? undefined : v || null));

const openingBase = z.object({
  title: z.string().trim().min(1, 'Required').max(120),
  departmentId: refId,
  designationId: refId,
  locationId: refId,
  employmentType: z.enum(CATEGORIES).default('FULL_TIME'),
  openings: z.number().int().min(1).max(100).default(1),
  description: optText(5000),
  status: z.enum(['DRAFT', 'OPEN', 'ON_HOLD', 'CLOSED']).default('DRAFT'),
  closesOn: dateStr.nullable().optional(),
});
export const openingSchema = openingBase;
export const openingUpdateSchema = openingBase.partial();
export const openingListQuery = z.object({ ...paging, status: z.enum(['DRAFT', 'OPEN', 'ON_HOLD', 'CLOSED']).optional(), q: z.string().trim().optional() });

const candidateFields = {
  firstName: z.string().trim().min(1, 'Required').max(60),
  lastName: z.string().trim().min(1, 'Required').max(60),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(150),
  phone: optText(30),
  source: optText(60),
  notes: optText(1000),
};
export const applySchema = z.object({
  candidateId: z.string().min(1).optional(),
  candidate: z.object(candidateFields).optional(),
}).refine((d) => d.candidateId || d.candidate, { message: 'Choose a candidate or enter their details', path: ['candidate'] });

export const applicationQuery = z.object({
  ...paging,
  openingId: z.string().optional(),
  stage: z.enum(STAGES).optional(),
  q: z.string().trim().optional(),
});
export const stageSchema = z.object({
  to: z.enum(STAGES),
  note: optText(500),
});
export const ratingSchema = z.object({ rating: z.number().int().min(1).max(5).nullable() });
export const interviewSchema = z.object({
  round: z.number().int().min(1).max(10).default(1),
  scheduledAt: z.string().datetime('Pick a date and time').transform((v) => new Date(v)),
  mode: z.enum(['ONSITE', 'VIDEO', 'PHONE']).default('ONSITE'),
  interviewerId: z.string().min(1, 'Choose an interviewer'),
});
export const feedbackSchema = z.object({
  feedback: optText(2000),
  result: z.enum(['PENDING', 'PASS', 'FAIL']).optional(),
}).refine((d) => d.feedback !== undefined || d.result !== undefined, 'Nothing to update');
export const hireSchema = z.object({
  joiningDate: dateStr,
  category: z.enum(CATEGORIES).default('FULL_TIME'),
  workEmail: z.string().trim().toLowerCase().email().max(150).optional(),
  phone: optText(30),
  departmentId: refId,
  designationId: refId,
  locationId: refId,
  managerId: refId,
});
