// Pure chat rules (no database).
export const MAX_BODY = 2000;
export const MAX_GROUP_MEMBERS = 256;
export const DELETE_WINDOW_MS = 48 * 60 * 60 * 1000;

// Two people always share the same key, whoever starts the chat.
export const directKey = (a, b) => [a, b].sort().join(':');

// Single tick = sent, two grey = delivered to everyone, two blue = read by everyone.
export function messageStatus(message, others) {
  if (!others.length) return 'SENT';
  const at = message.createdAt.getTime();
  if (others.every((o) => o.lastReadAt && o.lastReadAt.getTime() >= at)) return 'READ';
  if (others.every((o) => o.lastDeliveredAt && o.lastDeliveredAt.getTime() >= at)) return 'DELIVERED';
  return 'SENT';
}

export const canDeleteForEveryone = (message, userId, now = new Date()) =>
  message.senderId === userId && message.kind === 'TEXT' && !message.deletedAt && now.getTime() - message.createdAt.getTime() <= DELETE_WINDOW_MS;

export const preview = (body, max = 80) => {
  const one = String(body ?? '').replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
};

// When the last admin leaves, the longest-standing remaining member takes over.
export function nextAdmin(remaining) {
  if (!remaining.length || remaining.some((m) => m.role === 'ADMIN')) return null;
  return [...remaining].sort((a, b) => a.joinedAt - b.joinedAt)[0].userId;
}
