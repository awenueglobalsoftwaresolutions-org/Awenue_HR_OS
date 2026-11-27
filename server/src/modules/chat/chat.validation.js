import { z } from 'zod';
import { MAX_BODY, MAX_GROUP_MEMBERS } from './chat.logic.js';

const ids = (max) => z.array(z.string().min(1)).max(max);

export const createSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('DIRECT'), userId: z.string().min(1, 'Choose a person') }),
  z.object({
    type: z.literal('GROUP'),
    title: z.string().trim().min(1, 'Give the group a name').max(60),
    memberIds: ids(MAX_GROUP_MEMBERS - 1).default([]),
    addDepartmentId: z.string().min(1).optional(),
  }),
]);
export const sendSchema = z.object({
  body: z.string().trim().min(1, 'Type a message').max(MAX_BODY, `Messages can be up to ${MAX_BODY} characters`),
  replyToId: z.string().min(1).optional(),
});
export const messagesQuery = z.object({
  before: z.string().datetime().optional().transform((v) => (v ? new Date(v) : undefined)),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});
export const renameSchema = z.object({ title: z.string().trim().min(1, 'Give the group a name').max(60) });
export const addMembersSchema = z.object({ userIds: ids(100).min(1, 'Choose at least one person') });
export const peopleQuery = z.object({ q: z.string().trim().max(60).optional() });
