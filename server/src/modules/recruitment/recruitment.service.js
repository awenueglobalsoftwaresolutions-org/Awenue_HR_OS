import { prisma } from '../../config/db.js';
import { HttpError } from '../../middleware/error.js';
import { audit } from '../../shared/audit/audit.service.js';
import { notify } from '../../shared/notifications/notification.service.js';
import { create as createEmployee } from '../employees/employee.service.js';
import { canHire, canMoveStage, canSchedule, isFilled } from './recruitment.logic.js';

const LINK = '/recruitment';
const can = (user, perm) => user.permissions.includes(perm);
const tokens = (q) => (q || '').split(/\s+/).filter(Boolean);
const fullName = (c) => `${c.firstName} ${c.lastName}`;

// Adds department, designation and location names and a count of applications per stage.
async function decorateOpenings(rows) {
  const ids = (k) => [...new Set(rows.map((r) => r[k]).filter(Boolean))];
  const [depts, desigs, locs, counts] = await Promise.all([
    prisma.department.findMany({ where: { id: { in: ids('departmentId') } }, select: { id: true, name: true } }),
    prisma.designation.findMany({ where: { id: { in: ids('designationId') } }, select: { id: true, title: true } }),
    prisma.location.findMany({ where: { id: { in: ids('locationId') } }, select: { id: true, name: true } }),
    prisma.application.groupBy({ by: ['openingId', 'stage'], where: { openingId: { in: rows.map((r) => r.id) } }, _count: { _all: true } }),
  ]);
  const d = Object.fromEntries(depts.map((x) => [x.id, x.name]));
  const g = Object.fromEntries(desigs.map((x) => [x.id, x.title]));
  const l = Object.fromEntries(locs.map((x) => [x.id, x.name]));
  const pipeline = {};
  for (const c of counts) (pipeline[c.openingId] ??= {})[c.stage] = c._count._all;
  return rows.map((r) => ({
    ...r,
    departmentName: d[r.departmentId] ?? null,
    designationTitle: g[r.designationId] ?? null,
    locationName: l[r.locationId] ?? null,
    pipeline: pipeline[r.id] ?? {},
  }));
}

// ---------- Openings
export async function listOpenings(query) {
  const where = {};
  if (query.status) where.status = query.status;
  for (const t of tokens(query.q)) where.AND = [...(where.AND ?? []), { title: { contains: t, mode: 'insensitive' } }];
  const [rows, total] = await Promise.all([
    prisma.jobOpening.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.limit, take: query.limit }),
    prisma.jobOpening.count({ where }),
  ]);
  return { items: await decorateOpenings(rows), total, page: query.page, limit: query.limit };
}

export async function getOpening(id) {
  const row = await prisma.jobOpening.findUnique({ where: { id } });
  if (!row) throw new HttpError(404, 'Job opening not found');
  return (await decorateOpenings([row]))[0];
}

export async function createOpening(data, user, ip) {
  const row = await prisma.jobOpening.create({ data: { ...data, createdById: user.id } });
  await audit({ actorId: user.id, action: 'CREATE', entity: 'JobOpening', entityId: row.id, after: { title: row.title, status: row.status }, ip });
  return row;
}

export async function updateOpening(id, data, user, ip) {
  const before = await prisma.jobOpening.findUnique({ where: { id } });
  if (!before) throw new HttpError(404, 'Job opening not found');
  if (data.openings !== undefined && data.openings < before.filledCount) throw new HttpError(400, `${before.filledCount} position(s) are already filled`);
  const row = await prisma.jobOpening.update({ where: { id }, data });
  await audit({ actorId: user.id, action: 'UPDATE', entity: 'JobOpening', entityId: id, before: { status: before.status, openings: before.openings }, after: data, ip });
  return row;
}

// ---------- Applications
async function upsertCandidate(c) {
  const existing = await prisma.candidate.findUnique({ where: { email: c.email } });
  if (existing) return existing;
  return prisma.candidate.create({ data: { ...c } });
}

export async function apply(openingId, data, user, ip) {
  const opening = await prisma.jobOpening.findUnique({ where: { id: openingId } });
  if (!opening) throw new HttpError(404, 'Job opening not found');
  if (opening.status !== 'OPEN') throw new HttpError(400, 'Applications are only accepted for open positions');
  const candidate = data.candidateId
    ? await prisma.candidate.findUnique({ where: { id: data.candidateId } })
    : await upsertCandidate(data.candidate);
  if (!candidate) throw new HttpError(400, 'Candidate not found');
  if (await prisma.application.findUnique({ where: { openingId_candidateId: { openingId, candidateId: candidate.id } } })) {
    throw new HttpError(409, `${fullName(candidate)} has already applied for this position`);
  }
  const row = await prisma.$transaction(async (tx) => {
    const app = await tx.application.create({ data: { openingId, candidateId: candidate.id } });
    await tx.applicationEvent.create({ data: { applicationId: app.id, fromStage: null, toStage: 'APPLIED', actorId: user.id } });
    return app;
  });
  await audit({ actorId: user.id, action: 'APPLICATION_CREATE', entity: 'Application', entityId: row.id, after: { opening: opening.title }, ip });
  return row;
}

export async function listApplications(query) {
  const and = [];
  if (query.openingId) and.push({ openingId: query.openingId });
  if (query.stage) and.push({ stage: query.stage });
  for (const t of tokens(query.q)) {
    and.push({ candidate: { OR: ['firstName', 'lastName', 'email'].map((f) => ({ [f]: { contains: t, mode: 'insensitive' } })) } });
  }
  const where = { AND: and };
  const [rows, total] = await Promise.all([
    prisma.application.findMany({
      where, orderBy: { updatedAt: 'desc' }, skip: (query.page - 1) * query.limit, take: query.limit,
      include: { candidate: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } }, opening: { select: { id: true, title: true } } },
    }),
    prisma.application.count({ where }),
  ]);
  return { items: rows, total, page: query.page, limit: query.limit };
}

export async function getApplication(id) {
  const app = await prisma.application.findUnique({
    where: { id },
    include: {
      candidate: true,
      opening: { select: { id: true, title: true, status: true, openings: true, filledCount: true } },
      events: { orderBy: { createdAt: 'asc' } },
      interviews: { orderBy: [{ round: 'asc' }, { scheduledAt: 'asc' }] },
    },
  });
  if (!app) throw new HttpError(404, 'Application not found');
  return app;
}

export async function moveStage(id, data, user, ip) {
  const app = await prisma.application.findUnique({ where: { id } });
  if (!app) throw new HttpError(404, 'Application not found');
  if (!canMoveStage(app.stage, data.to)) throw new HttpError(409, `Cannot move a candidate from ${app.stage.toLowerCase()} to ${data.to.toLowerCase()}`);
  if (data.to === 'REJECTED' && !data.note) throw new HttpError(400, 'Add a reason for rejecting this candidate');
  await prisma.$transaction(async (tx) => {
    await tx.application.update({ where: { id }, data: { stage: data.to } });
    await tx.applicationEvent.create({ data: { applicationId: id, fromStage: app.stage, toStage: data.to, actorId: user.id, note: data.note ?? null } });
  });
  await audit({ actorId: user.id, action: 'APPLICATION_STAGE', entity: 'Application', entityId: id, before: { stage: app.stage }, after: { stage: data.to }, ip });
  return getApplication(id);
}

export async function setRating(id, rating, user, ip) {
  const app = await prisma.application.findUnique({ where: { id } });
  if (!app) throw new HttpError(404, 'Application not found');
  await prisma.application.update({ where: { id }, data: { rating } });
  await audit({ actorId: user.id, action: 'APPLICATION_RATE', entity: 'Application', entityId: id, before: { rating: app.rating }, after: { rating }, ip });
  return getApplication(id);
}

// ---------- Interviews
export async function scheduleInterview(appId, data, user, ip) {
  const app = await prisma.application.findUnique({ where: { id: appId }, include: { candidate: true } });
  if (!app) throw new HttpError(404, 'Application not found');
  if (!canSchedule(app.stage)) throw new HttpError(409, 'Move the candidate to the interview stage before scheduling');
  const interviewer = await prisma.user.findFirst({ where: { id: data.interviewerId, isActive: true }, select: { id: true } });
  if (!interviewer) throw new HttpError(400, 'Interviewer not found or inactive');
  const row = await prisma.interview.create({
    data: { applicationId: appId, round: data.round, scheduledAt: data.scheduledAt, mode: data.mode, interviewerId: data.interviewerId },
  });
  await audit({ actorId: user.id, action: 'INTERVIEW_SCHEDULE', entity: 'Interview', entityId: row.id, after: { candidate: fullName(app.candidate), round: data.round }, ip });
  await notify([data.interviewerId], {
    title: 'Interview scheduled',
    body: `${fullName(app.candidate)} · round ${data.round} · ${data.scheduledAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`,
    link: LINK,
  });
  return row;
}

export async function submitFeedback(interviewId, data, user, ip) {
  const iv = await prisma.interview.findUnique({ where: { id: interviewId } });
  if (!iv) throw new HttpError(404, 'Interview not found');
  if (iv.interviewerId !== user.id && !can(user, 'recruitment.manage')) throw new HttpError(403, 'Only the interviewer can add feedback');
  const row = await prisma.interview.update({
    where: { id: interviewId },
    data: { ...(data.feedback !== undefined && { feedback: data.feedback }), ...(data.result !== undefined && { result: data.result }) },
  });
  await audit({ actorId: user.id, action: 'INTERVIEW_FEEDBACK', entity: 'Interview', entityId: interviewId, after: { result: row.result }, ip });
  return row;
}

export async function myInterviews(user) {
  const rows = await prisma.interview.findMany({
    where: { interviewerId: user.id, scheduledAt: { gte: new Date(Date.now() - 7 * 864e5) } },
    orderBy: { scheduledAt: 'asc' }, take: 50,
    include: { application: { select: { id: true, stage: true, candidate: { select: { firstName: true, lastName: true, email: true } }, opening: { select: { title: true } } } } },
  });
  return rows.map((r) => ({ ...r, candidate: fullName(r.application.candidate), position: r.application.opening.title }));
}

// ---------- Hiring: creates the employee record through the employee module
export async function hire(appId, data, user, ip) {
  const app = await prisma.application.findUnique({ where: { id: appId }, include: { candidate: true, opening: true } });
  if (!app) throw new HttpError(404, 'Application not found');
  if (!canHire(app.stage, app.employeeId)) throw new HttpError(409, app.employeeId ? 'This candidate is already hired' : 'Only candidates with an offer can be hired');
  if (isFilled(app.opening.filledCount, app.opening.openings)) throw new HttpError(409, 'All positions for this role are filled');

  const emp = await createEmployee({
    firstName: app.candidate.firstName,
    lastName: app.candidate.lastName,
    workEmail: data.workEmail ?? app.candidate.email,
    phone: data.phone ?? app.candidate.phone ?? null,
    category: data.category,
    joiningDate: data.joiningDate,
    departmentId: data.departmentId ?? app.opening.departmentId ?? null,
    designationId: data.designationId ?? app.opening.designationId ?? null,
    locationId: data.locationId ?? app.opening.locationId ?? null,
    managerId: data.managerId ?? null,
  }, user, ip);

  await prisma.$transaction(async (tx) => {
    await tx.application.update({ where: { id: appId }, data: { stage: 'HIRED', employeeId: emp.id } });
    const filled = app.opening.filledCount + 1;
    await tx.jobOpening.update({
      where: { id: app.openingId },
      data: { filledCount: filled, ...(isFilled(filled, app.opening.openings) && { status: 'CLOSED' }) },
    });
    await tx.applicationEvent.create({ data: { applicationId: appId, fromStage: 'OFFER', toStage: 'HIRED', actorId: user.id, note: `Employee ${emp.employeeCode} created` } });
  });
  await audit({ actorId: user.id, action: 'CANDIDATE_HIRED', entity: 'Application', entityId: appId, after: { employeeId: emp.id, employeeCode: emp.employeeCode }, ip });
  return { applicationId: appId, employeeId: emp.id, employeeCode: emp.employeeCode };
}
