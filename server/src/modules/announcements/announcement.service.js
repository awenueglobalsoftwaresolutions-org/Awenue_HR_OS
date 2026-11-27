import { prisma } from '../../config/db.js';
import { HttpError } from '../../middleware/error.js';
import { audit } from '../../shared/audit/audit.service.js';
import { notify } from '../../shared/notifications/notification.service.js';
import { DAY } from '../leave/leave.dates.js';

const LINK = '/announcements';
const FIELD = { DEPARTMENT: 'departmentId', LOCATION: 'locationId', TEAM: 'teamId' };

// Everything an employee may see: company-wide posts plus posts for their own department, location and team.
async function audienceFilter(userId) {
  const emp = await prisma.employee.findFirst({ where: { userId, deletedAt: null }, select: { departmentId: true, locationId: true, teamId: true } });
  const or = [{ audience: 'ALL' }];
  if (emp?.departmentId) or.push({ audience: 'DEPARTMENT', audienceId: emp.departmentId });
  if (emp?.locationId) or.push({ audience: 'LOCATION', audienceId: emp.locationId });
  if (emp?.teamId) or.push({ audience: 'TEAM', audienceId: emp.teamId });
  return or;
}
const visibleWhere = (now, audienceOr) => ({
  deletedAt: null,
  publishedAt: { not: null, lte: now },
  AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, { OR: audienceOr }],
});
const authorNames = async (ids) => {
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, email: true, employee: { select: { firstName: true, lastName: true } } } });
  return Object.fromEntries(users.map((u) => [u.id, u.employee ? `${u.employee.firstName} ${u.employee.lastName}` : u.email]));
};

// User ids of everyone a post is aimed at (active accounts only).
export async function audienceUserIds(a) {
  if (a.audience === 'ALL') return (await prisma.user.findMany({ where: { isActive: true }, select: { id: true } })).map((u) => u.id);
  const emps = await prisma.employee.findMany({ where: { deletedAt: null, isActive: true, [FIELD[a.audience]]: a.audienceId }, select: { userId: true } });
  return emps.map((e) => e.userId).filter(Boolean);
}

// Sends the publish notification once for every post whose publish time has arrived.
// Called whenever announcements are read or changed, so scheduled posts go out without a background worker.
export async function dispatchDue() {
  const now = new Date();
  const due = await prisma.announcement.findMany({ where: { deletedAt: null, publishedAt: { not: null, lte: now }, notifiedAt: null }, take: 20 });
  for (const a of due) {
    const claimed = await prisma.announcement.updateMany({ where: { id: a.id, notifiedAt: null }, data: { notifiedAt: now } });
    if (!claimed.count) continue; // another request sent it
    await notify(await audienceUserIds(a), { title: `New announcement: ${a.title}`, body: a.body.slice(0, 140), link: LINK });
  }
}

export async function unreadAnnouncementCount(userId) {
  const now = new Date();
  const [reads, audienceOr] = await Promise.all([prisma.announcementRead.findMany({ where: { userId }, select: { announcementId: true } }), audienceFilter(userId)]);
  return prisma.announcement.count({ where: { ...visibleWhere(now, audienceOr), id: { notIn: reads.map((r) => r.announcementId) } } });
}

// ---------- Feed (everyone with announcements.read)
export async function feed(userId, query) {
  await dispatchDue();
  const now = new Date();
  const [reads, audienceOr] = await Promise.all([
    prisma.announcementRead.findMany({ where: { userId }, select: { announcementId: true, acknowledgedAt: true } }),
    audienceFilter(userId),
  ]);
  const readMap = new Map(reads.map((r) => [r.announcementId, r]));
  const base = visibleWhere(now, audienceOr);
  const where = query.unreadOnly ? { ...base, id: { notIn: [...readMap.keys()] } } : base;
  const [rows, total, unread] = await Promise.all([
    prisma.announcement.findMany({
      where, orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }], skip: (query.page - 1) * query.limit, take: query.limit,
      select: { id: true, title: true, body: true, publishedAt: true, expiresAt: true, createdById: true, requiresAck: true, pinned: true, audience: true },
    }),
    prisma.announcement.count({ where }),
    prisma.announcement.count({ where: { ...base, id: { notIn: [...readMap.keys()] } } }),
  ]);
  const authors = await authorNames([...new Set(rows.map((r) => r.createdById))]);
  return {
    items: rows.map((r) => {
      const rd = readMap.get(r.id);
      return { ...r, author: authors[r.createdById] ?? 'HR', read: !!rd, acknowledged: !!rd?.acknowledgedAt };
    }),
    total, unread, page: query.page, limit: query.limit,
  };
}

export async function markRead(userId, id) {
  const audienceOr = await audienceFilter(userId);
  const a = await prisma.announcement.findFirst({ where: { id, ...visibleWhere(new Date(), audienceOr) }, select: { id: true } });
  if (!a) throw new HttpError(404, 'Announcement not found');
  await prisma.announcementRead.upsert({ where: { announcementId_userId: { announcementId: id, userId } }, update: {}, create: { announcementId: id, userId } });
}

export async function acknowledge(userId, id) {
  const audienceOr = await audienceFilter(userId);
  const a = await prisma.announcement.findFirst({ where: { id, ...visibleWhere(new Date(), audienceOr) } });
  if (!a) throw new HttpError(404, 'Announcement not found');
  if (!a.requiresAck) throw new HttpError(400, 'This announcement does not need acknowledgement');
  const now = new Date();
  await prisma.announcementRead.upsert({
    where: { announcementId_userId: { announcementId: id, userId } },
    update: { acknowledgedAt: now },
    create: { announcementId: id, userId, acknowledgedAt: now },
  });
}

export async function markAllRead(userId) {
  const visible = await prisma.announcement.findMany({ where: visibleWhere(new Date(), await audienceFilter(userId)), select: { id: true } });
  const have = new Set((await prisma.announcementRead.findMany({
    where: { userId, announcementId: { in: visible.map((v) => v.id) } }, select: { announcementId: true },
  })).map((r) => r.announcementId));
  const missing = visible.filter((v) => !have.has(v.id));
  if (missing.length) await prisma.announcementRead.createMany({ data: missing.map((v) => ({ announcementId: v.id, userId })), skipDuplicates: true });
  return { marked: missing.length };
}

// ---------- Management (HR)
export async function listAll(query) {
  const now = new Date();
  const where = { deletedAt: null };
  if (query.status === 'draft') where.publishedAt = null;
  if (query.status === 'scheduled') where.publishedAt = { gt: now };
  if (query.status === 'published') { where.publishedAt = { not: null, lte: now }; where.OR = [{ expiresAt: null }, { expiresAt: { gt: now } }]; }
  if (query.status === 'expired') { where.publishedAt = { not: null, lte: now }; where.expiresAt = { lte: now }; }
  const [rows, total] = await Promise.all([
    prisma.announcement.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.limit, take: query.limit }),
    prisma.announcement.count({ where }),
  ]);
  const shape = (a) => ({
    ...a,
    status: !a.publishedAt ? 'draft' : a.publishedAt > now ? 'scheduled' : a.expiresAt && a.expiresAt <= now ? 'expired' : 'published',
  });
  return { items: rows.map(shape), total, page: query.page, limit: query.limit };
}

export async function stats(id) {
  const a = await prisma.announcement.findFirst({ where: { id, deletedAt: null } });
  if (!a) throw new HttpError(404, 'Announcement not found');
  const targets = await audienceUserIds(a);
  const reads = await prisma.announcementRead.findMany({ where: { announcementId: id, userId: { in: targets } }, select: { acknowledgedAt: true } });
  return { targetCount: targets.length, read: reads.length, acknowledged: reads.filter((r) => r.acknowledgedAt).length, requiresAck: a.requiresAck };
}

// Resolves the publish time for a create or update. Returns undefined when the caller did not set one.
function resolvePublish(data, before, now) {
  if (data.publishAt) {
    if (data.publishAt <= now) throw new HttpError(400, 'The scheduled time has already passed. Pick a later time or publish now.');
    return data.publishAt;
  }
  if (data.publish === true && !before?.publishedAt) return now;
  return undefined;
}

export async function create(data, user, ip) {
  const now = new Date();
  const publishedAt = data.publishAt || data.publish ? resolvePublish(data, null, now) ?? null : null;
  const expiresAt = data.expiresOn ? new Date(data.expiresOn.getTime() + DAY) : null;
  if (expiresAt && expiresAt <= (publishedAt ?? now)) throw new HttpError(400, 'The expiry date must be after the publish date');
  const row = await prisma.announcement.create({
    data: {
      title: data.title, body: data.body, audience: data.audience, audienceId: data.audience === 'ALL' ? null : data.audienceId,
      requiresAck: data.requiresAck, pinned: data.pinned, publishedAt, expiresAt, createdById: user.id,
    },
  });
  await audit({ actorId: user.id, action: 'CREATE', entity: 'Announcement', entityId: row.id, after: { title: row.title, audience: row.audience, scheduled: !!publishedAt && publishedAt > now }, ip });
  if (publishedAt && publishedAt <= now) await dispatchDue();
  return row;
}

export async function update(id, data, user, ip) {
  const before = await prisma.announcement.findFirst({ where: { id, deletedAt: null } });
  if (!before) throw new HttpError(404, 'Announcement not found');
  const now = new Date();
  const live = before.publishedAt && before.publishedAt <= now;
  if (data.publish === false && live) throw new HttpError(409, 'Published announcements cannot be unpublished');
  if (live && data.publishAt !== undefined) throw new HttpError(409, 'Published announcements cannot be rescheduled');
  const publishedAt = resolvePublish(data, before, now);
  const audience = data.audience ?? before.audience;
  if (audience !== 'ALL' && !(data.audienceId ?? before.audienceId)) throw new HttpError(400, 'Choose which department, location or team should see this');
  const expiresAt = data.expiresOn === undefined ? undefined : data.expiresOn ? new Date(data.expiresOn.getTime() + DAY) : null;
  const effectivePublish = publishedAt ?? before.publishedAt;
  if (expiresAt && effectivePublish && expiresAt <= effectivePublish) throw new HttpError(400, 'The expiry date must be after the publish date');
  const row = await prisma.announcement.update({
    where: { id },
    data: {
      ...(data.title !== undefined && { title: data.title }),
      ...(data.body !== undefined && { body: data.body }),
      ...(data.audience !== undefined && { audience: data.audience, audienceId: data.audience === 'ALL' ? null : data.audienceId ?? before.audienceId }),
      ...(data.audience === undefined && data.audienceId !== undefined && { audienceId: data.audienceId }),
      ...(data.requiresAck !== undefined && { requiresAck: data.requiresAck }),
      ...(data.pinned !== undefined && { pinned: data.pinned }),
      ...(expiresAt !== undefined && { expiresAt }),
      ...(publishedAt !== undefined && { publishedAt }),
    },
  });
  await audit({ actorId: user.id, action: 'UPDATE', entity: 'Announcement', entityId: id, before: { title: before.title, audience: before.audience }, after: { title: row.title, audience: row.audience }, ip });
  if (row.publishedAt && row.publishedAt <= now) await dispatchDue();
  return row;
}

export async function remove(id, user, ip) {
  const row = await prisma.announcement.findFirst({ where: { id, deletedAt: null } });
  if (!row) throw new HttpError(404, 'Announcement not found');
  await prisma.announcement.update({ where: { id }, data: { deletedAt: new Date() } });
  await audit({ actorId: user.id, action: 'DELETE', entity: 'Announcement', entityId: id, before: { title: row.title }, ip });
}
