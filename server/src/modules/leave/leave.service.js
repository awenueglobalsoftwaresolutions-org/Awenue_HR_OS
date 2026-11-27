import { prisma } from '../../config/db.js';
import { HttpError } from '../../middleware/error.js';
import { audit } from '../../shared/audit/audit.service.js';
import { notify } from '../../shared/notifications/notification.service.js';
import { getSettings } from '../../shared/settings/settings.service.js';
import { approverUserIds } from '../../shared/approvals/approvers.js';
import { countWorkingDays, DAY, iso, leaveYearLabel, leaveYearOf, leaveYearRange, todayUTC } from './leave.dates.js';

const MAX_SPAN_DAYS = 120;
const can = (user, perm) => user.permissions.includes(perm);
const dateRange = (a, b) => `${iso(a)}${+a === +b ? '' : ` to ${iso(b)}`}`;
const nameOf = (e) => `${e.firstName} ${e.lastName}`;
const empBrief = { select: { id: true, employeeCode: true, firstName: true, lastName: true, userId: true, managerId: true, department: { select: { name: true } } } };

async function config() {
  const s = await getSettings();
  return { workingDays: s.workweek.workingDays, startMonth: s.general.fiscalYearStartMonth };
}

async function myEmployee(user) {
  const emp = await prisma.employee.findFirst({ where: { userId: user.id, deletedAt: null } });
  if (!emp) throw new HttpError(400, 'Your account is not linked to an employee record');
  return emp;
}

// ---------- Leave types
export async function listTypes(query) {
  const where = {};
  if (query.active !== undefined) where.isActive = query.active;
  if (query.q) where.OR = [{ name: { contains: query.q, mode: 'insensitive' } }, { code: { contains: query.q, mode: 'insensitive' } }];
  const [items, total] = await Promise.all([
    prisma.leaveType.findMany({ where, orderBy: { name: 'asc' }, skip: (query.page - 1) * query.limit, take: query.limit }),
    prisma.leaveType.count({ where }),
  ]);
  return { items, total, page: query.page, limit: query.limit };
}

async function assertTypeFree(data, excludeId) {
  const or = [data.name && { name: data.name }, data.code && { code: data.code }].filter(Boolean);
  if (!or.length) return;
  if (await prisma.leaveType.findFirst({ where: { OR: or, ...(excludeId && { NOT: { id: excludeId } }) } })) {
    throw new HttpError(409, 'A leave type with this name or code already exists');
  }
}
export async function createType(data, user, ip) {
  await assertTypeFree(data);
  const row = await prisma.leaveType.create({ data });
  await audit({ actorId: user.id, action: 'CREATE', entity: 'LeaveType', entityId: row.id, after: data, ip });
  return row;
}
export async function updateType(id, data, user, ip) {
  const before = await prisma.leaveType.findUnique({ where: { id } });
  if (!before) throw new HttpError(404, 'Leave type not found');
  await assertTypeFree(data, id);
  const row = await prisma.leaveType.update({ where: { id }, data });
  await audit({ actorId: user.id, action: 'UPDATE', entity: 'LeaveType', entityId: id, before: Object.fromEntries(Object.keys(data).map((k) => [k, before[k]])), after: data, ip });
  return row;
}

// ---------- Holidays
export async function listHolidays(year) {
  const y = year ?? new Date().getUTCFullYear();
  return prisma.holiday.findMany({ where: { date: { gte: new Date(Date.UTC(y, 0, 1)), lte: new Date(Date.UTC(y, 11, 31)) } }, orderBy: { date: 'asc' } });
}
export async function createHoliday(data, user, ip) {
  if (await prisma.holiday.findUnique({ where: { date: data.date } })) throw new HttpError(409, 'A holiday already exists on this date');
  const row = await prisma.holiday.create({ data });
  await audit({ actorId: user.id, action: 'CREATE', entity: 'Holiday', entityId: row.id, after: { ...data, date: iso(data.date) }, ip });
  return row;
}
export async function updateHoliday(id, data, user, ip) {
  if (!(await prisma.holiday.findUnique({ where: { id } }))) throw new HttpError(404, 'Holiday not found');
  if (data.date && (await prisma.holiday.findFirst({ where: { date: data.date, NOT: { id } } }))) throw new HttpError(409, 'A holiday already exists on this date');
  const row = await prisma.holiday.update({ where: { id }, data });
  await audit({ actorId: user.id, action: 'UPDATE', entity: 'Holiday', entityId: id, after: { ...data, ...(data.date && { date: iso(data.date) }) }, ip });
  return row;
}
export async function deleteHoliday(id, user, ip) {
  const row = await prisma.holiday.findUnique({ where: { id } });
  if (!row) throw new HttpError(404, 'Holiday not found');
  await prisma.holiday.delete({ where: { id } });
  await audit({ actorId: user.id, action: 'DELETE', entity: 'Holiday', entityId: id, before: { name: row.name, date: iso(row.date) }, ip });
}

// ---------- Day calculation
export async function calculate({ startDate, endDate, halfDay }) {
  const { workingDays, startMonth } = await config();
  if (endDate < startDate) throw new HttpError(400, 'End date cannot be before start date');
  if ((endDate - startDate) / DAY >= MAX_SPAN_DAYS) throw new HttpError(400, `Leave cannot span more than ${MAX_SPAN_DAYS} days`);
  const year = leaveYearOf(startDate, startMonth);
  if (leaveYearOf(endDate, startMonth) !== year) throw new HttpError(400, 'Leave cannot span two leave years. Please split it into two requests.');
  const hol = await prisma.holiday.findMany({ where: { date: { gte: startDate, lte: endDate }, isOptional: false }, select: { date: true } });
  let days = countWorkingDays(startDate, endDate, workingDays, new Set(hol.map((h) => iso(h.date))));
  if (halfDay) {
    if (+startDate !== +endDate) throw new HttpError(400, 'Half-day leave must be a single day');
    if (days === 0) throw new HttpError(400, 'Selected date is not a working day');
    days = 0.5;
  }
  if (days === 0) throw new HttpError(400, 'Selected dates contain no working days');
  return { days, year, yearLabel: leaveYearLabel(year, startMonth) };
}

// ---------- Balances
async function ensureBalances(employeeIds, year) {
  const types = await prisma.leaveType.findMany({ where: { isActive: true } });
  const have = await prisma.leaveBalance.findMany({ where: { employeeId: { in: employeeIds }, year }, select: { employeeId: true, leaveTypeId: true } });
  const keys = new Set(have.map((b) => `${b.employeeId}|${b.leaveTypeId}`));
  const data = [];
  for (const employeeId of employeeIds) for (const t of types) if (!keys.has(`${employeeId}|${t.id}`)) data.push({ employeeId, leaveTypeId: t.id, year, allocated: t.defaultDays });
  if (data.length) await prisma.leaveBalance.createMany({ data, skipDuplicates: true });
}

async function pendingByType(employeeId, year, startMonth) {
  const { from, to } = leaveYearRange(year, startMonth);
  const rows = await prisma.leaveRequest.groupBy({ by: ['leaveTypeId'], where: { employeeId, status: 'PENDING', startDate: { gte: from, lte: to } }, _sum: { days: true } });
  return Object.fromEntries(rows.map((r) => [r.leaveTypeId, r._sum.days ?? 0]));
}

export async function myBalances(user, yearParam) {
  const emp = await myEmployee(user);
  const { startMonth } = await config();
  const year = yearParam ?? leaveYearOf(todayUTC(), startMonth);
  await ensureBalances([emp.id], year);
  const [rows, pending] = await Promise.all([
    prisma.leaveBalance.findMany({ where: { employeeId: emp.id, year, leaveType: { isActive: true } }, include: { leaveType: true }, orderBy: { leaveType: { name: 'asc' } } }),
    pendingByType(emp.id, year, startMonth),
  ]);
  return {
    year, yearLabel: leaveYearLabel(year, startMonth),
    balances: rows.map((b) => {
      const p = pending[b.leaveTypeId] ?? 0;
      return { id: b.id, leaveTypeId: b.leaveTypeId, name: b.leaveType.name, code: b.leaveType.code, isPaid: b.leaveType.isPaid, allocated: b.allocated, used: b.used, pending: p, remaining: b.allocated - b.used - p };
    }),
  };
}

export async function listBalances(query) {
  const { startMonth } = await config();
  const year = query.year ?? leaveYearOf(todayUTC(), startMonth);
  const where = { deletedAt: null, isActive: true };
  const tokens = (query.q || '').split(/\s+/).filter(Boolean);
  if (tokens.length) where.AND = tokens.map((t) => ({ OR: ['firstName', 'lastName', 'employeeCode'].map((f) => ({ [f]: { contains: t, mode: 'insensitive' } })) }));
  const [emps, total] = await Promise.all([
    prisma.employee.findMany({ where, select: { id: true, employeeCode: true, firstName: true, lastName: true }, orderBy: { employeeCode: 'asc' }, skip: (query.page - 1) * query.limit, take: query.limit }),
    prisma.employee.count({ where }),
  ]);
  const ids = emps.map((e) => e.id);
  await ensureBalances(ids, year);
  const rows = await prisma.leaveBalance.findMany({ where: { employeeId: { in: ids }, year, leaveType: { isActive: true } }, include: { leaveType: true }, orderBy: { leaveType: { name: 'asc' } } });
  const items = emps.map((e) => ({
    employee: e,
    balances: rows.filter((b) => b.employeeId === e.id).map((b) => ({ id: b.id, name: b.leaveType.name, code: b.leaveType.code, allocated: b.allocated, used: b.used })),
  }));
  return { items, total, page: query.page, limit: query.limit, year, yearLabel: leaveYearLabel(year, startMonth) };
}

export async function adjustBalance(id, { allocated }, user, ip) {
  const b = await prisma.leaveBalance.findUnique({ where: { id }, include: { leaveType: true } });
  if (!b) throw new HttpError(404, 'Balance not found');
  if (allocated < b.used) throw new HttpError(400, `Allocation cannot be lower than the ${b.used} day(s) already used`);
  const row = await prisma.leaveBalance.update({ where: { id }, data: { allocated } });
  await audit({ actorId: user.id, action: 'BALANCE_ADJUST', entity: 'LeaveBalance', entityId: id, before: { allocated: b.allocated }, after: { allocated, employeeId: b.employeeId, type: b.leaveType.code, year: b.year }, ip });
  return row;
}

// ---------- Requests
const requestInclude = { leaveType: { select: { id: true, name: true, code: true, isPaid: true, defaultDays: true } }, employee: empBrief };

async function mustRequest(id) {
  const r = await prisma.leaveRequest.findUnique({ where: { id }, include: requestInclude });
  if (!r) throw new HttpError(404, 'Leave request not found');
  return r;
}

export async function apply(data, user, ip) {
  const emp = await myEmployee(user);
  if (!emp.isActive) throw new HttpError(403, 'Inactive employees cannot apply for leave');
  const type = await prisma.leaveType.findFirst({ where: { id: data.leaveTypeId, isActive: true } });
  if (!type) throw new HttpError(400, 'Leave type not found or inactive');
  const { days, year } = await calculate(data);
  const { startMonth } = await config();

  const clash = await prisma.leaveRequest.findFirst({ where: { employeeId: emp.id, status: { in: ['PENDING', 'APPROVED'] }, startDate: { lte: data.endDate }, endDate: { gte: data.startDate } } });
  if (clash) throw new HttpError(409, `You already have ${clash.status.toLowerCase()} leave from ${dateRange(clash.startDate, clash.endDate)}`);

  if (type.isPaid) { // unpaid types are not limited by balance
    await ensureBalances([emp.id], year);
    const bal = await prisma.leaveBalance.findUnique({ where: { employeeId_leaveTypeId_year: { employeeId: emp.id, leaveTypeId: type.id, year } } });
    const pending = (await pendingByType(emp.id, year, startMonth))[type.id] ?? 0;
    const remaining = bal.allocated - bal.used - pending;
    if (days > remaining) throw new HttpError(400, `Insufficient ${type.name} balance: ${remaining} day(s) available, ${days} requested`);
  }

  const row = await prisma.$transaction(async (tx) => {
    const r = await tx.leaveRequest.create({
      data: { employeeId: emp.id, leaveTypeId: type.id, startDate: data.startDate, endDate: data.endDate, days, halfDay: data.halfDay, reason: data.reason ?? null },
      include: requestInclude,
    });
    await tx.leaveApproval.create({ data: { requestId: r.id, approverId: user.id, action: 'PENDING', note: data.reason ?? null } });
    return r;
  });
  await audit({ actorId: user.id, action: 'LEAVE_APPLY', entity: 'LeaveRequest', entityId: row.id, after: { type: type.code, from: iso(data.startDate), to: iso(data.endDate), days }, ip });
  await notify(await approverUserIds(emp, 'leave.manage'), { title: 'Leave request awaiting approval', body: `${nameOf(emp)} requested ${days} day(s) of ${type.name} (${dateRange(data.startDate, data.endDate)}).`, link: '/leave' });
  return row;
}

export async function decide(id, action, note, user, ip) {
  const req = await mustRequest(id);
  if (req.status !== 'PENDING') throw new HttpError(409, `This request is already ${req.status.toLowerCase()}`);
  if (req.employee.userId === user.id) throw new HttpError(403, 'You cannot decide your own leave request');
  const me = await prisma.employee.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } });
  const isManager = can(user, 'leave.approve') && me && req.employee.managerId === me.id;
  if (!can(user, 'leave.manage') && !isManager) throw new HttpError(403, 'Only the reporting manager or HR can decide this request');
  if (action === 'REJECTED' && (!note || note.length < 3)) throw new HttpError(400, 'Please give a reason for rejecting the request');

  const { startMonth } = await config();
  const year = leaveYearOf(req.startDate, startMonth);
  if (action === 'APPROVED') await ensureBalances([req.employeeId], year);

  await prisma.$transaction(async (tx) => {
    if (action === 'APPROVED') {
      const where = { employeeId: req.employeeId, leaveTypeId: req.leaveTypeId, year };
      const bal = (await tx.leaveBalance.findFirst({ where })) ?? (await tx.leaveBalance.create({ data: { ...where, allocated: req.leaveType.defaultDays ?? 0 } }));
      if (req.leaveType.isPaid) {
        // conditional update: only succeeds if enough balance remains (safe against concurrent approvals)
        const ok = await tx.leaveBalance.updateMany({ where: { id: bal.id, used: { lte: bal.allocated - req.days } }, data: { used: { increment: req.days } } });
        if (!ok.count) throw new HttpError(400, 'Insufficient leave balance to approve this request');
      } else {
        await tx.leaveBalance.update({ where: { id: bal.id }, data: { used: { increment: req.days } } });
      }
    }
    await tx.leaveRequest.update({ where: { id }, data: { status: action } });
    await tx.leaveApproval.create({ data: { requestId: id, approverId: user.id, action, note: note || null } });
  });
  await audit({ actorId: user.id, action: action === 'APPROVED' ? 'LEAVE_APPROVE' : 'LEAVE_REJECT', entity: 'LeaveRequest', entityId: id, after: { note: note || null }, ip });
  await notify([req.employee.userId], {
    title: `Leave ${action === 'APPROVED' ? 'approved' : 'rejected'}`,
    body: `Your ${req.leaveType.name} request (${dateRange(req.startDate, req.endDate)}) was ${action.toLowerCase()}.${note ? ` Note: ${note}` : ''}`,
    link: '/leave',
  });
  return getOne(id, user);
}

export async function cancel(id, user, ip) {
  const req = await mustRequest(id);
  const own = req.employee.userId === user.id;
  const hr = can(user, 'leave.manage');
  if (!own && !hr) throw new HttpError(403, 'You can only cancel your own leave');
  if (!['PENDING', 'APPROVED'].includes(req.status)) throw new HttpError(409, `This request is already ${req.status.toLowerCase()}`);
  if (req.status === 'APPROVED' && !hr && req.startDate <= todayUTC()) throw new HttpError(409, 'Leave that has already started cannot be cancelled. Please contact HR.');

  const { startMonth } = await config();
  const year = leaveYearOf(req.startDate, startMonth);
  await prisma.$transaction(async (tx) => {
    if (req.status === 'APPROVED') {
      await tx.leaveBalance.updateMany({ where: { employeeId: req.employeeId, leaveTypeId: req.leaveTypeId, year }, data: { used: { decrement: req.days } } });
    }
    await tx.leaveRequest.update({ where: { id }, data: { status: 'CANCELLED' } });
    await tx.leaveApproval.create({ data: { requestId: id, approverId: user.id, action: 'CANCELLED', note: null } });
  });
  await audit({ actorId: user.id, action: 'LEAVE_CANCEL', entity: 'LeaveRequest', entityId: id, ip });
  const text = `${req.leaveType.name} (${dateRange(req.startDate, req.endDate)})`;
  if (!own) await notify([req.employee.userId], { title: 'Leave cancelled by HR', body: `Your ${text} was cancelled.`, link: '/leave' });
  else if (req.status === 'APPROVED') await notify(await approverUserIds(req.employee, 'leave.manage'), { title: 'Approved leave cancelled', body: `${nameOf(req.employee)} cancelled ${text}.`, link: '/leave' });
  return getOne(id, user);
}

export async function list(query, user) {
  const where = {};
  if (query.scope === 'mine') {
    where.employeeId = (await myEmployee(user)).id;
  } else if (query.scope === 'team') {
    if (!can(user, 'leave.approve')) throw new HttpError(403, 'Forbidden');
    where.employee = { managerId: (await myEmployee(user)).id };
  } else if (!can(user, 'leave.manage')) {
    throw new HttpError(403, 'Forbidden');
  }
  if (query.status) where.status = query.status;
  if (query.leaveTypeId) where.leaveTypeId = query.leaveTypeId;
  if (query.from) where.endDate = { gte: query.from };
  if (query.to) where.startDate = { lte: query.to };
  const tokens = query.scope === 'mine' ? [] : (query.q || '').split(/\s+/).filter(Boolean);
  if (tokens.length) {
    where.AND = tokens.map((t) => ({ employee: { OR: ['firstName', 'lastName', 'employeeCode'].map((f) => ({ [f]: { contains: t, mode: 'insensitive' } })) } }));
  }
  const [items, total] = await Promise.all([
    prisma.leaveRequest.findMany({ where, include: requestInclude, orderBy: [{ createdAt: 'desc' }], skip: (query.page - 1) * query.limit, take: query.limit }),
    prisma.leaveRequest.count({ where }),
  ]);
  return { items, total, page: query.page, limit: query.limit };
}

export async function getOne(id, user) {
  const req = await prisma.leaveRequest.findUnique({ where: { id }, include: { ...requestInclude, history: { orderBy: { createdAt: 'asc' } } } });
  if (!req) throw new HttpError(404, 'Leave request not found');
  if (req.employee.userId !== user.id && !can(user, 'leave.manage')) {
    const me = can(user, 'leave.approve') && (await prisma.employee.findFirst({ where: { userId: user.id }, select: { id: true } }));
    if (!me || req.employee.managerId !== me.id) throw new HttpError(404, 'Leave request not found');
  }
  const users = await prisma.user.findMany({
    where: { id: { in: [...new Set(req.history.map((h) => h.approverId))] } },
    select: { id: true, email: true, employee: { select: { firstName: true, lastName: true } } },
  });
  const label = Object.fromEntries(users.map((u) => [u.id, u.employee ? nameOf(u.employee) : u.email]));
  return { ...req, history: req.history.map((h) => ({ ...h, actor: label[h.approverId] ?? 'Unknown' })) };
}

// ---------- Read-only interfaces for other modules (e.g. attendance reports)
export async function approvedLeaveDates(employeeIds, from, to) {
  const rows = await prisma.leaveRequest.findMany({
    where: { employeeId: { in: employeeIds }, status: 'APPROVED', startDate: { lte: to }, endDate: { gte: from } },
    select: { employeeId: true, startDate: true, endDate: true },
  });
  const map = new Map();
  for (const r of rows) {
    const set = map.get(r.employeeId) ?? new Set();
    for (let t = Math.max(r.startDate.getTime(), from.getTime()); t <= Math.min(r.endDate.getTime(), to.getTime()); t += DAY) set.add(iso(new Date(t)));
    map.set(r.employeeId, set);
  }
  return map;
}
export async function publicHolidayDates(from, to) {
  const rows = await prisma.holiday.findMany({ where: { date: { gte: from, lte: to }, isOptional: false }, select: { date: true } });
  return new Set(rows.map((h) => iso(h.date)));
}
