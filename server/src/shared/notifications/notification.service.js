import { prisma } from '../../config/db.js';

// Shared in-app notifications. Never throws: a failed notification must not break the main operation.
export async function notify(userIds, { title, body = null, link = null }) {
  const ids = [...new Set((userIds || []).filter(Boolean))];
  if (!ids.length) return;
  try {
    await prisma.notification.createMany({ data: ids.map((userId) => ({ userId, title, body, link })) });
  } catch (err) {
    console.error('notify failed:', err.message);
  }
}

export const listForUser = (userId, { limit = 20, unreadOnly = false } = {}) =>
  prisma.notification.findMany({
    where: { userId, ...(unreadOnly && { readAt: null }) },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

export const unreadCount = (userId) => prisma.notification.count({ where: { userId, readAt: null } });

export const markRead = (userId, id) =>
  prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });

export const markAllRead = (userId) =>
  prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
