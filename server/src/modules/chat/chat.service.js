import { prisma } from '../../config/db.js';
import { HttpError } from '../../middleware/error.js';
import { audit } from '../../shared/audit/audit.service.js';
import { MAX_GROUP_MEMBERS, canDeleteForEveryone, directKey, messageStatus, nextAdmin, preview } from './chat.logic.js';

const can = (user, perm) => user.permissions.includes(perm);
const tokens = (q) => (q || '').split(/\s+/).filter(Boolean);

// ---------- people
const USER_CARD = { id: true, email: true, employee: { select: { firstName: true, lastName: true, employeeCode: true, designation: { select: { title: true } }, department: { select: { name: true } } } } };
const card = (u) => ({
  userId: u.id,
  name: u.employee ? `${u.employee.firstName} ${u.employee.lastName}` : u.email,
  employeeCode: u.employee?.employeeCode ?? null,
  subtitle: u.employee ? [u.employee.designation?.title, u.employee.department?.name].filter(Boolean).join(' · ') : 'Account',
});
async function cards(userIds) {
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(userIds)] } }, select: USER_CARD });
  return Object.fromEntries(users.map((u) => [u.id, card(u)]));
}

// Directory for starting chats: names only, active accounts, never yourself.
export async function people(user, q) {
  const and = tokens(q).map((t) => ({ OR: [
    { email: { contains: t, mode: 'insensitive' } },
    { employee: { is: { firstName: { contains: t, mode: 'insensitive' } } } },
    { employee: { is: { lastName: { contains: t, mode: 'insensitive' } } } },
    { employee: { is: { employeeCode: { contains: t, mode: 'insensitive' } } } },
  ] }));
  const rows = await prisma.user.findMany({ where: { isActive: true, id: { not: user.id }, AND: and }, select: USER_CARD, take: 25, orderBy: { email: 'asc' } });
  return rows.map(card);
}

// ---------- membership
async function requireMember(conversationId, userId) {
  const m = await prisma.conversationMember.findFirst({ where: { conversationId, userId, leftAt: null }, include: { conversation: true } });
  if (!m) throw new HttpError(404, 'Conversation not found');
  return m;
}
const requireAdmin = (m) => { if (m.role !== 'ADMIN') throw new HttpError(403, 'Only group admins can do that'); };
const requireGroup = (m) => { if (m.conversation.type !== 'GROUP') throw new HttpError(400, 'This only applies to group chats'); };

async function systemMessage(tx, conversationId, senderId, body) {
  const now = new Date();
  await tx.message.create({ data: { conversationId, senderId, kind: 'SYSTEM', body, createdAt: now } });
  await tx.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: now } });
}
const joinNames = (names) => (names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`);

// ---------- conversations
async function unreadFor(conversationId, m, userId) {
  return prisma.message.count({
    where: { conversationId, kind: 'TEXT', deletedAt: null, senderId: { not: userId }, ...(m.lastReadAt && { createdAt: { gt: m.lastReadAt } }) },
  });
}

export async function listConversations(user) {
  const now = new Date();
  const memberships = await prisma.conversationMember.findMany({
    where: { userId: user.id, leftAt: null },
    include: { conversation: { include: { members: { where: { leftAt: null }, select: { userId: true, lastReadAt: true, lastDeliveredAt: true } } } } },
  });
  // Opening the chat list marks everything as delivered to this user.
  await prisma.conversationMember.updateMany({ where: { userId: user.id, leftAt: null }, data: { lastDeliveredAt: now } });

  const sorted = memberships
    .sort((a, b) => (b.conversation.lastMessageAt ?? b.conversation.createdAt) - (a.conversation.lastMessageAt ?? a.conversation.createdAt))
    .slice(0, 100);
  const others = sorted.flatMap((m) => m.conversation.members.map((x) => x.userId));
  const nameOf = await cards(others);

  return Promise.all(sorted.map(async (m) => {
    const c = m.conversation;
    const last = await prisma.message.findFirst({ where: { conversationId: c.id }, orderBy: { createdAt: 'desc' } });
    const otherMembers = c.members.filter((x) => x.userId !== user.id);
    const title = c.type === 'DIRECT' ? nameOf[otherMembers[0]?.userId]?.name ?? 'Former colleague' : c.title;
    let lastMessage = null;
    if (last) {
      const mine = last.senderId === user.id;
      lastMessage = {
        kind: last.kind, mine, createdAt: last.createdAt, deleted: !!last.deletedAt,
        text: last.deletedAt ? 'This message was deleted' : preview(last.body),
        senderName: last.kind === 'TEXT' && !mine && c.type === 'GROUP' ? (await cards([last.senderId]))[last.senderId]?.name?.split(' ')[0] : undefined,
        status: mine && last.kind === 'TEXT' && !last.deletedAt ? messageStatus(last, otherMembers) : undefined,
      };
    }
    return { id: c.id, type: c.type, title, memberCount: c.members.length, subtitle: c.type === 'DIRECT' ? nameOf[otherMembers[0]?.userId]?.subtitle : null, lastMessage, lastMessageAt: c.lastMessageAt, unread: await unreadFor(c.id, m, user.id) };
  }));
}

export async function unreadSummary(user) {
  const memberships = await prisma.conversationMember.findMany({ where: { userId: user.id, leftAt: null }, select: { conversationId: true, lastReadAt: true } });
  const counts = await Promise.all(memberships.map((m) => unreadFor(m.conversationId, m, user.id)));
  return { messages: counts.reduce((a, b) => a + b, 0), conversations: counts.filter((n) => n > 0).length };
}

export async function createConversation(data, user, ip) {
  if (data.type === 'DIRECT') {
    if (data.userId === user.id) throw new HttpError(400, 'You cannot start a chat with yourself');
    const other = await prisma.user.findFirst({ where: { id: data.userId, isActive: true }, select: { id: true } });
    if (!other) throw new HttpError(404, 'Person not found or no longer active');
    const key = directKey(user.id, other.id);
    const existing = await prisma.conversation.findUnique({ where: { directKey: key } });
    if (existing) return { id: existing.id, created: false };
    const now = new Date();
    const conv = await prisma.conversation.create({
      data: { type: 'DIRECT', directKey: key, createdById: user.id, members: { create: [{ userId: user.id, lastReadAt: now, lastDeliveredAt: now }, { userId: other.id, lastReadAt: now }] } },
    });
    return { id: conv.id, created: true };
  }

  // Group
  let ids = new Set(data.memberIds);
  if (data.addDepartmentId) {
    if (!can(user, 'chat.manage')) throw new HttpError(403, 'Only HR can add a whole department');
    const staff = await prisma.employee.findMany({ where: { departmentId: data.addDepartmentId, deletedAt: null, isActive: true, userId: { not: null } }, select: { userId: true } });
    staff.forEach((s) => ids.add(s.userId));
  }
  ids.delete(user.id);
  if (ids.size < 1) throw new HttpError(400, 'Add at least one other person');
  if (ids.size + 1 > MAX_GROUP_MEMBERS) throw new HttpError(400, `Groups can have up to ${MAX_GROUP_MEMBERS} members`);
  const valid = await prisma.user.findMany({ where: { id: { in: [...ids] }, isActive: true }, select: { id: true } });
  if (valid.length !== ids.size) throw new HttpError(400, 'Some people were not found or are no longer active');

  const now = new Date();
  const creator = (await cards([user.id]))[user.id];
  const conv = await prisma.$transaction(async (tx) => {
    const c = await tx.conversation.create({
      data: {
        type: 'GROUP', title: data.title, createdById: user.id,
        members: { create: [{ userId: user.id, role: 'ADMIN', lastReadAt: now, lastDeliveredAt: now }, ...valid.map((v) => ({ userId: v.id, lastReadAt: now }))] },
      },
    });
    await systemMessage(tx, c.id, user.id, `${creator.name} created the group "${data.title}"`);
    return c;
  });
  await audit({ actorId: user.id, action: 'CHAT_GROUP_CREATE', entity: 'Conversation', entityId: conv.id, after: { title: data.title, members: valid.length + 1 }, ip });
  return { id: conv.id, created: true };
}

export async function conversationInfo(conversationId, user) {
  const me = await requireMember(conversationId, user.id);
  const members = await prisma.conversationMember.findMany({ where: { conversationId, leftAt: null }, orderBy: { joinedAt: 'asc' } });
  const who = await cards(members.map((m) => m.userId));
  const c = me.conversation;
  const title = c.type === 'DIRECT' ? who[members.find((m) => m.userId !== user.id)?.userId]?.name : c.title;
  return {
    id: c.id, type: c.type, title, isAdmin: me.role === 'ADMIN',
    members: members.map((m) => ({ ...who[m.userId], role: m.role, you: m.userId === user.id })),
  };
}

// ---------- messages
export async function getMessages(conversationId, user, { before, limit }) {
  const me = await requireMember(conversationId, user.id);
  const now = new Date();
  await prisma.conversationMember.update({ where: { conversationId_userId: { conversationId, userId: user.id } }, data: { lastDeliveredAt: now } });

  const rows = await prisma.message.findMany({
    where: { conversationId, ...(before && { createdAt: { lt: before } }) },
    orderBy: { createdAt: 'desc' }, take: limit + 1,
    include: { replyTo: { select: { id: true, body: true, senderId: true, deletedAt: true, kind: true } } },
  });
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit).reverse();
  const others = await prisma.conversationMember.findMany({ where: { conversationId, leftAt: null, userId: { not: user.id } }, select: { lastReadAt: true, lastDeliveredAt: true } });
  const who = await cards(page.flatMap((m) => [m.senderId, m.replyTo?.senderId].filter(Boolean)));

  return {
    hasMore,
    isGroup: me.conversation.type === 'GROUP',
    items: page.map((m) => {
      const mine = m.senderId === user.id;
      return {
        id: m.id, kind: m.kind, createdAt: m.createdAt, mine,
        senderId: m.senderId, senderName: who[m.senderId]?.name ?? 'Former colleague',
        deleted: !!m.deletedAt, body: m.deletedAt ? null : m.body,
        status: mine && m.kind === 'TEXT' && !m.deletedAt ? messageStatus(m, others) : undefined,
        canDelete: canDeleteForEveryone(m, user.id, now),
        replyTo: m.replyTo ? { id: m.replyTo.id, senderName: who[m.replyTo.senderId]?.name ?? 'Former colleague', deleted: !!m.replyTo.deletedAt, body: m.replyTo.deletedAt ? null : preview(m.replyTo.body, 120) } : null,
      };
    }),
  };
}

export async function sendMessage(conversationId, { body, replyToId }, user) {
  const me = await requireMember(conversationId, user.id);
  if (me.conversation.type === 'DIRECT') {
    const other = await prisma.conversationMember.findFirst({ where: { conversationId, userId: { not: user.id } }, select: { userId: true } });
    const active = other && (await prisma.user.findFirst({ where: { id: other.userId, isActive: true }, select: { id: true } }));
    if (!active) throw new HttpError(409, 'This person is no longer active, so you cannot send messages');
  }
  if (replyToId && !(await prisma.message.findFirst({ where: { id: replyToId, conversationId }, select: { id: true } }))) {
    throw new HttpError(400, 'The message you are replying to was not found in this chat');
  }
  const now = new Date();
  const msg = await prisma.$transaction(async (tx) => {
    const m = await tx.message.create({ data: { conversationId, senderId: user.id, body, replyToId: replyToId ?? null, createdAt: now } });
    await tx.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: now } });
    await tx.conversationMember.update({ where: { conversationId_userId: { conversationId, userId: user.id } }, data: { lastReadAt: now, lastDeliveredAt: now } });
    return m;
  });
  return { id: msg.id, createdAt: msg.createdAt };
}

export async function markRead(conversationId, user) {
  await requireMember(conversationId, user.id);
  const now = new Date();
  await prisma.conversationMember.update({ where: { conversationId_userId: { conversationId, userId: user.id } }, data: { lastReadAt: now, lastDeliveredAt: now } });
}

export async function deleteMessage(messageId, user, ip) {
  const msg = await prisma.message.findUnique({ where: { id: messageId } });
  if (!msg) throw new HttpError(404, 'Message not found');
  await requireMember(msg.conversationId, user.id);
  if (msg.senderId !== user.id) throw new HttpError(403, 'You can only delete your own messages');
  if (!canDeleteForEveryone(msg, user.id)) throw new HttpError(409, 'Messages can only be deleted for everyone within 48 hours');
  await prisma.message.update({ where: { id: messageId }, data: { body: '', deletedAt: new Date() } });
  await audit({ actorId: user.id, action: 'CHAT_MESSAGE_DELETE', entity: 'Message', entityId: messageId, ip }); // content is never logged
}

// ---------- group management
export async function renameGroup(conversationId, title, user, ip) {
  const me = await requireMember(conversationId, user.id);
  requireGroup(me); requireAdmin(me);
  const name = (await cards([user.id]))[user.id].name;
  await prisma.$transaction(async (tx) => {
    await tx.conversation.update({ where: { id: conversationId }, data: { title } });
    await systemMessage(tx, conversationId, user.id, `${name} renamed the group to "${title}"`);
  });
  await audit({ actorId: user.id, action: 'CHAT_GROUP_RENAME', entity: 'Conversation', entityId: conversationId, after: { title }, ip });
}

export async function addMembers(conversationId, userIds, user, ip) {
  const me = await requireMember(conversationId, user.id);
  requireGroup(me); requireAdmin(me);
  const ids = [...new Set(userIds)].filter((id) => id !== user.id);
  const valid = await prisma.user.findMany({ where: { id: { in: ids }, isActive: true }, select: { id: true } });
  if (valid.length !== ids.length) throw new HttpError(400, 'Some people were not found or are no longer active');
  const current = await prisma.conversationMember.findMany({ where: { conversationId } });
  const activeIds = new Set(current.filter((m) => !m.leftAt).map((m) => m.userId));
  const toAdd = ids.filter((id) => !activeIds.has(id));
  if (!toAdd.length) throw new HttpError(409, 'Everyone you selected is already in the group');
  if (activeIds.size + toAdd.length > MAX_GROUP_MEMBERS) throw new HttpError(400, `Groups can have up to ${MAX_GROUP_MEMBERS} members`);
  const now = new Date();
  const names = Object.values(await cards(toAdd)).map((c) => c.name);
  const actor = (await cards([user.id]))[user.id].name;
  const had = new Set(current.map((m) => m.userId));
  await prisma.$transaction(async (tx) => {
    for (const id of toAdd) {
      if (had.has(id)) await tx.conversationMember.update({ where: { conversationId_userId: { conversationId, userId: id } }, data: { leftAt: null, role: 'MEMBER', joinedAt: now, lastReadAt: now } });
      else await tx.conversationMember.create({ data: { conversationId, userId: id, joinedAt: now, lastReadAt: now } });
    }
    await systemMessage(tx, conversationId, user.id, `${actor} added ${joinNames(names)}`);
  });
  await audit({ actorId: user.id, action: 'CHAT_GROUP_ADD', entity: 'Conversation', entityId: conversationId, after: { added: toAdd.length }, ip });
}

// Leaving yourself is open to everyone; removing someone else needs an admin.
export async function removeMember(conversationId, targetUserId, user, ip) {
  const me = await requireMember(conversationId, user.id);
  requireGroup(me);
  const leaving = targetUserId === user.id;
  if (!leaving) requireAdmin(me);
  const target = await prisma.conversationMember.findFirst({ where: { conversationId, userId: targetUserId, leftAt: null } });
  if (!target) throw new HttpError(404, 'That person is not in this group');
  const who = await cards([user.id, targetUserId]);
  await prisma.$transaction(async (tx) => {
    await tx.conversationMember.update({ where: { conversationId_userId: { conversationId, userId: targetUserId } }, data: { leftAt: new Date(), role: 'MEMBER' } });
    const remaining = await tx.conversationMember.findMany({ where: { conversationId, leftAt: null } });
    const promote = nextAdmin(remaining);
    if (promote) await tx.conversationMember.update({ where: { conversationId_userId: { conversationId, userId: promote } }, data: { role: 'ADMIN' } });
    await systemMessage(tx, conversationId, user.id, leaving ? `${who[user.id].name} left` : `${who[user.id].name} removed ${who[targetUserId].name}`);
  });
  await audit({ actorId: user.id, action: leaving ? 'CHAT_GROUP_LEAVE' : 'CHAT_GROUP_REMOVE', entity: 'Conversation', entityId: conversationId, after: { userId: targetUserId }, ip });
}
