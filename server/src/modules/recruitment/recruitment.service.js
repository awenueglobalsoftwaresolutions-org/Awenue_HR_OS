import { prisma } from '../../config/db.js';
import { HttpError } from '../../middleware/error.js';
import { audit } from '../../shared/audit/audit.service.js';
import { notify } from '../../shared/notifications/notification.service.js';
import { create as createEmployee } from '../employees/employee.service.js';
import { canHire, canMoveStage, canOfferMove, canSchedule, isFilled, recommendation, scorecardAverage } from './recruitment.logic.js';
import { softDeleteDocument, storeDocument } from '../documents/document.service.js';
import { startPlan } from '../onboarding/onboarding.service.js';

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
  // Latest offer per application, so the board can show offer badges.
  const latest = {};
  for (const o of await prisma.offer.findMany({ where: { applicationId: { in: rows.map((r) => r.id) } }, orderBy: { createdAt: 'desc' }, select: { applicationId: true, status: true } })) {
    latest[o.applicationId] ??= o.status;
  }
  return { items: rows.map((r) => ({ ...r, offerStatus: latest[r.id] ?? null })), total, page: query.page, limit: query.limit };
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
  return { ...app, onboarding: await onboardingFor(app.employeeId) };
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
    data: { ...(data.feedback !== undefined && { feedback: data.feedback }), ...(data.result !== undefined && { result: data.result }), ...(data.scores !== undefined && { scores: data.scores }) },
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
  const accepted = await prisma.offer.findFirst({ where: { applicationId: appId, status: 'ACCEPTED' }, orderBy: { createdAt: 'desc' } });
  if (!accepted) throw new HttpError(409, 'The candidate must accept an offer before they can be hired');
  const joiningDate = data.joiningDate ?? accepted.joiningDate;
  if (!joiningDate) throw new HttpError(400, 'Set a joining date on the offer, or enter one here');

  // The checklist is checked before anything is created, so a bad choice never leaves half a hire behind.
  let templateId = data.onboardingTemplateId ?? null;
  if (templateId) {
    const t = await prisma.onboardingTemplate.findFirst({ where: { id: templateId, isActive: true }, include: { _count: { select: { tasks: true } } } });
    if (!t || !t._count.tasks) throw new HttpError(400, 'That onboarding checklist is not available');
  } else {
    const active = await prisma.onboardingTemplate.findMany({ where: { isActive: true }, select: { id: true }, take: 2 });
    if (active.length === 1) templateId = active[0].id;
  }

  const emp = await createEmployee({
    firstName: app.candidate.firstName,
    lastName: app.candidate.lastName,
    workEmail: data.workEmail ?? app.candidate.email,
    phone: data.phone ?? app.candidate.phone ?? null,
    category: data.category,
    joiningDate,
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
  await audit({ actorId: user.id, action: 'CANDIDATE_HIRED', entity: 'Application', entityId: appId, after: { employeeId: emp.id, employeeCode: emp.employeeCode, checklist: templateId ? 'started' : 'none' }, ip });

  // Hiring is the trigger for onboarding: the new employee's checklist starts on the same request.
  let onboarding = { started: false, planId: null, reason: 'No onboarding checklist is set up yet. Create one in Onboarding.' };
  if (templateId) {
    try {
      const plan = await startPlan({ employeeId: emp.id, templateId }, user, ip);
      onboarding = { started: true, planId: plan.id, reason: null };
    } catch (err) {
      onboarding = { started: false, planId: null, reason: `Hired, but the checklist could not start: ${err.message}` };
    }
  }
  return { applicationId: appId, employeeId: emp.id, employeeCode: emp.employeeCode, onboarding };
}

// ---------- Candidate profile
export async function getCandidate(id) {
  const c = await prisma.candidate.findUnique({
    where: { id },
    include: {
      applications: {
        orderBy: { createdAt: 'desc' },
        include: {
          opening: { select: { id: true, title: true, status: true } },
          offers: { orderBy: { createdAt: 'desc' } },
          interviews: { orderBy: [{ round: 'asc' }, { scheduledAt: 'asc' }] },
          events: { orderBy: { createdAt: 'asc' } },
        },
      },
    },
  });
  if (!c) throw new HttpError(404, 'Candidate not found');
  const resumes = await prisma.document.findMany({ where: { candidateId: id, deletedAt: null }, select: { id: true, title: true, fileName: true, sizeBytes: true, createdAt: true }, orderBy: { createdAt: 'desc' } });
  const applications = await Promise.all(c.applications.map(async (a) => ({
    ...a,
    onboarding: await onboardingFor(a.employeeId),
    scorecards: a.interviews.map((iv) => {
      const avg = scorecardAverage(iv.scores);
      return { id: iv.id, round: iv.round, result: iv.result, feedback: iv.feedback, scores: iv.scores, average: avg, recommendation: recommendation(avg) };
    }),
  })));
  return { ...c, resumes, applications };
}

// Checklist progress for a hired application, or null if no checklist has started.
async function onboardingFor(employeeId) {
  if (!employeeId) return null;
  const plan = await prisma.onboardingPlan.findUnique({ where: { employeeId }, include: { items: { select: { status: true } } } });
  if (!plan) return null;
  return { id: plan.id, status: plan.status, done: plan.items.filter((i) => i.status !== 'PENDING').length, total: plan.items.length };
}

export async function updateCandidate(id, data, user, ip) {
  const before = await prisma.candidate.findUnique({ where: { id } });
  if (!before) throw new HttpError(404, 'Candidate not found');
  if (data.email && data.email !== before.email && (await prisma.candidate.findUnique({ where: { email: data.email } }))) {
    throw new HttpError(409, 'Another candidate already uses this email');
  }
  await prisma.candidate.update({ where: { id }, data });
  await audit({ actorId: user.id, action: 'CANDIDATE_UPDATE', entity: 'Candidate', entityId: id, before: { email: before.email }, after: { fields: Object.keys(data) }, ip });
  return getCandidate(id);
}

export async function uploadResume(id, buffer, fileName, user, ip) {
  const c = await prisma.candidate.findUnique({ where: { id } });
  if (!c) throw new HttpError(404, 'Candidate not found');
  const doc = await storeDocument({ buffer, fileName, title: `Resume · ${fullName(c)}`, category: 'OTHER', candidateId: id, uploadedById: user.id, ip });
  return { id: doc.id, title: doc.title, fileName: doc.fileName };
}

export async function removeResume(id, docId, user, ip) {
  const doc = await prisma.document.findFirst({ where: { id: docId, candidateId: id, deletedAt: null } });
  if (!doc) throw new HttpError(404, 'File not found');
  await softDeleteDocument(docId);
  await audit({ actorId: user.id, action: 'CANDIDATE_RESUME_REMOVE', entity: 'Candidate', entityId: id, ip });
}

// ---------- Offers
export async function createOffer(appId, data, user, ip) {
  const app = await prisma.application.findUnique({ where: { id: appId } });
  if (!app) throw new HttpError(404, 'Application not found');
  if (app.stage !== 'OFFER') throw new HttpError(409, 'Move the candidate to the offer stage before making an offer');
  const open = await prisma.offer.findFirst({ where: { applicationId: appId, status: { in: ['DRAFT', 'SENT'] } } });
  if (open) throw new HttpError(409, 'There is already an open offer. Withdraw it before making a new one');
  const offer = await prisma.offer.create({ data: { applicationId: appId, offeredCtc: data.offeredCtc, joiningDate: data.joiningDate ?? null, notes: data.notes ?? null, createdById: user.id } });
  await audit({ actorId: user.id, action: 'OFFER_CREATE', entity: 'Offer', entityId: offer.id, after: { applicationId: appId }, ip }); // salary is not logged
  return offer;
}

export async function moveOffer(offerId, action, user, ip) {
  const offer = await prisma.offer.findUnique({ where: { id: offerId } });
  if (!offer) throw new HttpError(404, 'Offer not found');
  const to = { send: 'SENT', accept: 'ACCEPTED', decline: 'DECLINED', withdraw: 'WITHDRAWN' }[action];
  if (!canOfferMove(offer.status, to)) throw new HttpError(409, `This offer is ${offer.status.toLowerCase()} and cannot be ${({ send: 'sent', accept: 'accepted', decline: 'declined', withdraw: 'withdrawn' })[action]}`);
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.offer.update({ where: { id: offerId }, data: { status: to, ...(to === 'SENT' && { sentAt: now }), ...(['ACCEPTED', 'DECLINED', 'WITHDRAWN'].includes(to) && { decidedAt: now }) } });
    if (to === 'ACCEPTED' || to === 'DECLINED') {
      await tx.applicationEvent.create({ data: { applicationId: offer.applicationId, fromStage: 'OFFER', toStage: 'OFFER', actorId: user.id, note: `Offer ${to.toLowerCase()} by candidate` } });
    }
  });
  await audit({ actorId: user.id, action: `OFFER_${to}`, entity: 'Offer', entityId: offerId, ip });
  return { id: offerId, status: to };
}

// ---------- Hiring reports
export async function hiringReport(query) {
  const DAY = 864e5;
  const where = { createdAt: { gte: query.from, lte: new Date(query.to.getTime() + DAY - 1) }, ...(query.openingId && { openingId: query.openingId }) };
  const apps = await prisma.application.findMany({ where, select: { id: true, stage: true, createdAt: true, candidate: { select: { source: true } } } });
  const funnel = Object.fromEntries(['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED', 'WITHDRAWN'].map((s) => [s, 0]));
  for (const a of apps) funnel[a.stage] += 1;
  const hiredIds = apps.filter((a) => a.stage === 'HIRED').map((a) => a.id);
  const hiredEvents = hiredIds.length ? await prisma.applicationEvent.findMany({ where: { applicationId: { in: hiredIds }, toStage: 'HIRED' }, select: { applicationId: true, createdAt: true } }) : [];
  const start = Object.fromEntries(apps.map((a) => [a.id, a.createdAt]));
  const days = hiredEvents.map((e) => (e.createdAt - start[e.applicationId]) / DAY);
  const bySource = {};
  for (const a of apps) {
    const k = a.candidate.source?.trim() || 'Not recorded';
    bySource[k] ??= { source: k, applied: 0, hired: 0 };
    bySource[k].applied += 1;
    if (a.stage === 'HIRED') bySource[k].hired += 1;
  }
  return {
    total: apps.length,
    funnel,
    hired: hiredIds.length,
    avgTimeToHireDays: days.length ? Math.round((days.reduce((x, y) => x + y, 0) / days.length) * 10) / 10 : null,
    bySource: Object.values(bySource).sort((a, b) => b.applied - a.applied),
  };
}
