import { z } from 'zod';

const contact = (max) => z.string().trim().max(max).nullable().optional();

export const contactSchema = z.object({
  phone: contact(30),
  address: contact(300),
}).strict()
  .refine((value) => value.phone !== undefined || value.address !== undefined, 'At least one contact field is required')
  .transform((value) => Object.fromEntries(
    Object.entries(value).filter(([, field]) => field !== undefined).map(([key, field]) => [key, field === '' ? null : field]),
  ));
