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
  scores: z.record(z.enum(['technical', 'communication', 'problem', 'ownership']), z.number().int().min(1).max(4)).optional(),
}).refine((d) => d.feedback !== undefined || d.result !== undefined || d.scores !== undefined, 'Nothing to update');
export const hireSchema = z.object({
  joiningDate: dateStr.nullable().optional(), // defaults to the joining date on the accepted offer
  onboardingTemplateId: refId,                 // checklist to start on joining; defaults to the only active one
  category: z.enum(CATEGORIES).default('FULL_TIME'),
  workEmail: z.string().trim().toLowerCase().email().max(150).optional(),
  phone: optText(30),
  departmentId: refId,
  designationId: refId,
  locationId: refId,
  managerId: refId,
});

const optTextC = (max) => z.string().trim().max(max).nullable().optional().transform((v) => (v === undefined ? undefined : v || null));
export const candidateUpdateSchema = z.object({
  firstName: z.string().trim().min(1).max(60).optional(),
  lastName: z.string().trim().min(1).max(60).optional(),
  email: z.string().trim().toLowerCase().email().max(150).optional(),
  phone: optTextC(30),
  source: optTextC(60),
  notes: optTextC(1000),
  currentTitle: optTextC(120),
  experienceYears: z.number().int().min(0).max(60).nullable().optional(),
  location: optTextC(120),
  tags: optTextC(200),
});
export const offerSchema = z.object({
  offeredCtc: z.number().int().min(1, 'Enter the annual amount').max(100000000),
  joiningDate: dateStr.nullable().optional(),
  notes: optTextC(500),
});
export const offerActionSchema = z.object({ action: z.enum(['send', 'accept', 'decline', 'withdraw']) });
export const reportQuery = z.object({ from: dateStr, to: dateStr, openingId: z.string().optional() });
export const resumeQuery = z.object({ fileName: z.string().trim().min(1, 'File name is required').max(200) });
