import { prisma } from '../../config/db.js';
import { HttpError } from '../../middleware/error.js';
import { audit } from '../../shared/audit/audit.service.js';
import { permissionUserIds } from '../../shared/approvals/approvers.js';
import { notify } from '../../shared/notifications/notification.service.js';
import { todayUTC } from '../leave/leave.dates.js';
import { addDays, isOverdue, planState } from './onboarding.logic.js';

const can = (user, perm) => user.permissions.includes(perm);
const LINK = '/onboarding';
const ITEM_ORDER = [{ dueDate: 'asc' }, { sortOrder: 'asc' }];
const fullName = (e) => `${e.firstName} ${e.lastName}`;
const tokens = (q) => (q || '').split(/\s+/).filter(Boolean);
const PLAN_INCLUDE = {
  employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true, userId: true, joiningDate: true, workEmail: true, department: { select: { name: true } }, designation: { select: { title: true } }, location: { select: { name: true } }, manager: { select: { firstName: true, lastName: true } } } },
  template: { select: { name: true } },
  items: { orderBy: ITEM_ORDER },
};

async function activeUserId(employeeId) {
  if (!employeeId) return null;
  const e = await prisma.employee.findUnique({ where: { id: employeeId }, select: { userId: true, user: { select: { isActive: true } } } });
  return e?.user?.isActive ? e.userId : null;
}
const shapeItem = (i, today) => ({
  id: i.id, title: i.title, description: i.description, category: i.category, ownerRole: i.ownerRole,
  ownerUserId: i.ownerUserId, ownerName: i.ownerName ?? null, dueDate: i.dueDate, status: i.status, note: i.note, completedAt: i.completedAt,
  overdue: isOverdue(i, today),
});
const shapePlan = (p, items, today) => ({
  id: p.id, status: p.status, startedAt: p.createdAt, completedAt: p.completedAt, employee: p.employee,
  template: p.template, progress: planState(p.items), items: items.map((i) => shapeItem(i, today)),
});

// ---------- Templates
export const listTemplates = () => prisma.onboardingTemplate.findMany({
  include: { tasks: { orderBy: { sortOrder: 'asc' } }, _count: { select: { plans: true } } },
  orderBy: { name: 'asc' },
});

export async function getTemplate(id) {
  const t = await prisma.onboardingTemplate.findUnique({ where: { id }, include: { tasks: { orderBy: { sortOrder: 'asc' } } } });
  if (!t) throw new HttpError(404, 'Template not found');
  return t;
}

export async function createTemplate(data, user, ip) {
  if (await prisma.onboardingTemplate.findUnique({ where: { name: data.name } })) throw new HttpError(409, 'A template with this name already exists');
  const row = await prisma.onboardingTemplate.create({
    data: {
      name: data.name, description: data.description ?? null, isActive: data.isActive,
      tasks: { create: data.tasks.map((t, i) => ({ ...t, sortOrder: i })) },
    },
    include: { tasks: { orderBy: { sortOrder: 'asc' } } },
  });
  await audit({ actorId: user.id, action: 'CREATE', entity: 'OnboardingTemplate', entityId: row.id, after: { name: row.name, tasks: row.tasks.length }, ip });
  return row;
}

export async function updateTemplate(id, data, user, ip) {
  const before = await getTemplate(id);
  if (data.name && data.name !== before.name && (await prisma.onboardingTemplate.findUnique({ where: { name: data.name } }))) {
    throw new HttpError(409, 'A template with this name already exists');
  }
  const { tasks, ...fields } = data;
  const row = await prisma.$transaction(async (tx) => {
    await tx.onboardingTemplate.update({ where: { id }, data: fields });
    if (tasks) {
      // Plans copy their tasks when started, so editing a template never changes existing plans.
      await tx.onboardingTemplateTask.deleteMany({ where: { templateId: id } });
      await tx.onboardingTemplateTask.createMany({ data: tasks.map((t, i) => ({ ...t, templateId: id, sortOrder: i })) });
    }
    return tx.onboardingTemplate.findUnique({ where: { id }, include: { tasks: { orderBy: { sortOrder: 'asc' } } } });
  });
  await audit({ actorId: user.id, action: 'UPDATE', entity: 'OnboardingTemplate', entityId: id, before: { name: before.name, isActive: before.isActive }, after: { name: row.name, isActive: row.isActive, tasks: row.tasks.length }, ip });
  return row;
}

// ---------- Plans
export async function startPlan({ employeeId, templateId }, user, ip) {
  const emp = await prisma.employee.findFirst({ where: { id: employeeId, deletedAt: null } });
  if (!emp) throw new HttpError(404, 'Employee not found');
  if (!emp.isActive) throw new HttpError(400, 'Cannot start onboarding for an inactive employee');
  const existing = await prisma.onboardingPlan.findUnique({ where: { employeeId } });
  if (existing && existing.status !== 'CANCELLED') throw new HttpError(409, 'This employee already has an onboarding plan');
  const tpl = await prisma.onboardingTemplate.findFirst({ where: { id: templateId, isActive: true }, include: { tasks: { orderBy: { sortOrder: 'asc' } } } });
  if (!tpl || !tpl.tasks.length) throw new HttpError(400, 'Template not found, inactive or has no tasks');

  const managerUserId = await activeUserId(emp.managerId);
  const ownerOf = (role) => (role === 'MANAGER' ? managerUserId : role === 'EMPLOYEE' ? emp.userId : null);
  const itemRows = tpl.tasks.map((t, i) => ({
    title: t.title, description: t.description, category: t.category, ownerRole: t.ownerRole,
    ownerUserId: ownerOf(t.ownerRole), dueDate: addDays(emp.joiningDate, t.dueDays), sortOrder: i,
  }));

  const plan = await prisma.$transaction(async (tx) => {
    if (existing) await tx.onboardingPlan.delete({ where: { id: existing.id } }); // restart after a cancelled plan
    const p = await tx.onboardingPlan.create({ data: { employeeId, templateId, startedById: user.id } });
    await tx.onboardingItem.createMany({ data: itemRows.map((r) => ({ ...r, planId: p.id })) });
    return p;
  });
  await audit({ actorId: user.id, action: 'ONBOARDING_START', entity: 'OnboardingPlan', entityId: plan.id, after: { employeeId, template: tpl.name, tasks: itemRows.length }, ip });

  const byOwner = new Map();
  for (const r of itemRows) if (r.ownerUserId) byOwner.set(r.ownerUserId, (byOwner.get(r.ownerUserId) ?? 0) + 1);
  for (const [uid, n] of byOwner) {
    await notify([uid], { title: 'Onboarding tasks assigned', body: `${n} task(s) for ${fullName(emp)}'s onboarding.`, link: LINK });
  }
  await notify(await permissionUserIds('onboarding.manage', user.id), { title: 'Onboarding started', body: `${fullName(emp)} has ${itemRows.length} onboarding task(s).`, link: LINK });
  return { id: plan.id };
}

export async function listPlans(query) {
  const where = {};
  if (query.status) where.status = query.status;
  const ts = tokens(query.q);
  if (ts.length) where.AND = ts.map((t) => ({ employee: { OR: ['firstName', 'lastName', 'employeeCode'].map((f) => ({ [f]: { contains: t, mode: 'insensitive' } })) } }));
  const [rows, total] = await Promise.all([
    prisma.onboardingPlan.findMany({
      where, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.limit, take: query.limit,
      include: {
        employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true, joiningDate: true, department: { select: { name: true } } } },
        template: { select: { name: true } },
        items: { select: { status: true, dueDate: true } },
      },
    }),
    prisma.onboardingPlan.count({ where }),
  ]);
  const today = todayUTC();
  return {
    items: rows.map((p) => ({
      id: p.id, status: p.status, startedAt: p.createdAt, completedAt: p.completedAt, employee: p.employee, template: p.template,
      progress: planState(p.items), overdue: p.items.filter((i) => isOverdue(i, today)).length,
    })),
    total, page: query.page, limit: query.limit,
  };
}

export async function getPlan(id, user) {
  const p = await prisma.onboardingPlan.findUnique({ where: { id }, include: PLAN_INCLUDE });
  if (!p) throw new HttpError(404, 'Onboarding plan not found');
  const today = todayUTC();
  const names = await namesForUsers(p.items.map((i) => i.ownerUserId));
  const items = p.items.map((i) => ({ ...i, ownerName: names[i.ownerUserId] ?? null }));
  if (can(user, 'onboarding.manage') || p.employee.userId === user.id) {
    return { ...shapePlan(p, items, today), source: await hiringSource(p.employeeId) };
  }
  const mine = items.filter((i) => i.ownerUserId === user.id);
  if (!mine.length) throw new HttpError(404, 'Onboarding plan not found');
  return { ...shapePlan(p, mine, today), source: null };
}

// Display names for task owners: the employee's name, or the login email when there is no employee record.
async function namesForUsers(userIds) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return {};
  const emps = await prisma.employee.findMany({ where: { userId: { in: ids } }, select: { userId: true, firstName: true, lastName: true } });
  const map = Object.fromEntries(emps.map((e) => [e.userId, `${e.firstName} ${e.lastName}`]));
  const missing = ids.filter((id) => !map[id]);
  if (missing.length) (await prisma.user.findMany({ where: { id: { in: missing } }, select: { id: true, email: true } })).forEach((u) => { map[u.id] = u.email; });
  return map;
}

// Where the joiner came from, so HR can jump back to the candidate and the opening.
async function hiringSource(employeeId) {
  const app = await prisma.application.findFirst({
    where: { employeeId }, select: { id: true, opening: { select: { title: true } }, candidate: { select: { firstName: true, lastName: true, source: true } } },
  });
  if (!app) return null;
  return { applicationId: app.id, candidate: `${app.candidate.firstName} ${app.candidate.lastName}`, opening: app.opening.title, source: app.candidate.source ?? null };
}

export async function myPlan(user) {
  const emp = await prisma.employee.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } });
  if (!emp) return null;
  const plan = await prisma.onboardingPlan.findUnique({ where: { employeeId: emp.id }, select: { id: true } });
  return plan ? getPlan(plan.id, user) : null;
}

export async function cancelPlan(id, user, ip) {
  const p = await prisma.onboardingPlan.findUnique({ where: { id } });
  if (!p) throw new HttpError(404, 'Onboarding plan not found');
  if (p.status !== 'IN_PROGRESS') throw new HttpError(409, `This plan is already ${p.status.toLowerCase()}`);
  await prisma.onboardingPlan.update({ where: { id }, data: { status: 'CANCELLED' } });
  await audit({ actorId: user.id, action: 'ONBOARDING_CANCEL', entity: 'OnboardingPlan', entityId: id, ip });
  return { ok: true };
}

// ---------- Tasks
export async function myItems(user, scope) {
  const items = await prisma.onboardingItem.findMany({
    where: { ownerUserId: user.id, plan: { status: { not: 'CANCELLED' } }, ...(scope === 'open' && { status: 'PENDING' }) },
    orderBy: ITEM_ORDER,
    include: { plan: { select: { id: true, status: true, employee: { select: { firstName: true, lastName: true, employeeCode: true } } } } },
  });
  const today = todayUTC();
  return items.map((i) => ({
    ...shapeItem(i, today), planId: i.plan.id, planStatus: i.plan.status,
    employee: fullName(i.plan.employee), employeeCode: i.plan.employee.employeeCode,
  }));
}

export async function updateItem(id, data, user, ip) {
  const item = await prisma.onboardingItem.findUnique({
    where: { id },
    include: { plan: { select: { id: true, status: true, employee: { select: { firstName: true, lastName: true } } } } },
  });
  if (!item) throw new HttpError(404, 'Task not found');
  if (!can(user, 'onboarding.manage') && item.ownerUserId !== user.id) throw new HttpError(403, 'Only the task owner or HR can update this task');
  if (item.plan.status === 'CANCELLED') throw new HttpError(409, 'This onboarding plan has been cancelled');

  const changes = {};
  if (data.status && data.status !== item.status) {
    const done = data.status !== 'PENDING';
    changes.status = data.status;
    changes.completedAt = done ? new Date() : null;
    changes.completedById = done ? user.id : null;
  }
  if (data.note !== undefined) changes.note = data.note;
  // Reassigning an owner or moving a due date is an HR decision; owners can only progress their own tasks.
  if ((data.ownerUserId !== undefined || data.dueDate !== undefined) && !can(user, 'onboarding.manage')) {
    throw new HttpError(403, 'Only HR can reassign tasks or change due dates');
  }
  if (data.dueDate !== undefined) changes.dueDate = data.dueDate;
  if (data.ownerUserId !== undefined && data.ownerUserId !== item.ownerUserId) {
    if (data.ownerUserId) {
      const owner = await prisma.user.findFirst({ where: { id: data.ownerUserId, isActive: true }, select: { id: true } });
      if (!owner) throw new HttpError(400, 'That person is not an active user, so they cannot own this task');
    }
    changes.ownerUserId = data.ownerUserId;
  }
  if (!Object.keys(changes).length) return shapeItem(item, todayUTC());

  const { row, completedNow } = await prisma.$transaction(async (tx) => {
    const updated = await tx.onboardingItem.update({ where: { id }, data: changes });
    const siblings = await tx.onboardingItem.findMany({ where: { planId: item.plan.id }, select: { status: true } });
    const complete = planState(siblings).complete;
    let completedNow = false;
    if (complete && item.plan.status === 'IN_PROGRESS') {
      await tx.onboardingPlan.update({ where: { id: item.plan.id }, data: { status: 'COMPLETED', completedAt: new Date() } });
      completedNow = true;
    } else if (!complete && item.plan.status === 'COMPLETED') {
      await tx.onboardingPlan.update({ where: { id: item.plan.id }, data: { status: 'IN_PROGRESS', completedAt: null } });
    }
    return { row: updated, completedNow };
  });

  await audit({ actorId: user.id, action: 'ONBOARDING_ITEM_UPDATE', entity: 'OnboardingItem', entityId: id, before: { status: item.status }, after: { status: row.status, note: row.note }, ip });
  if (changes.ownerUserId) {
    await notify([changes.ownerUserId], { title: 'Onboarding task assigned to you', body: `${item.title} for ${fullName(item.plan.employee)}.`, link: LINK });
  }
  if (completedNow) {
    await notify(await permissionUserIds('onboarding.manage', user.id), {
      title: 'Onboarding completed', body: `All onboarding tasks are done for ${fullName(item.plan.employee)}.`, link: LINK,
    });
  }
  return shapeItem(row, todayUTC());
}

// Copies a template with its tasks, so HR can adapt a standard checklist without touching the original.
export async function duplicateTemplate(id, user, ip) {
  const src = await getTemplate(id);
  let name = `${src.name} (copy)`;
  for (let n = 2; await prisma.onboardingTemplate.findUnique({ where: { name } }); n += 1) name = `${src.name} (copy ${n})`;
  const row = await prisma.onboardingTemplate.create({
    data: {
      name, description: src.description, isActive: false,
      tasks: { create: src.tasks.map((t, i) => ({ title: t.title, description: t.description, category: t.category, ownerRole: t.ownerRole, dueDays: t.dueDays, sortOrder: i })) },
    },
    include: { tasks: { orderBy: { sortOrder: 'asc' } } },
  });
  await audit({ actorId: user.id, action: 'DUPLICATE', entity: 'OnboardingTemplate', entityId: row.id, after: { from: src.name }, ip });
  return row;
}
