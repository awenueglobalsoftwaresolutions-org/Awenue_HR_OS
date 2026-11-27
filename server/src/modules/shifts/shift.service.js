import { prisma } from '../../config/db.js';
import { HttpError } from '../../middleware/error.js';
import { audit } from '../../shared/audit/audit.service.js';
import { getSettings } from '../../shared/settings/settings.service.js';
import { DAY, iso } from '../leave/leave.dates.js';
import { chunk, plannedDates } from './shift.logic.js';

const SHIFT_SELECT = { id: true, code: true, name: true, startTime: true, endTime: true, breakMinutes: true, graceMinutes: true };
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const MAX_ROSTER_DAYS = 31;
const MAX_ASSIGN_DAYS = 366;
const MAX_ASSIGN_EMPLOYEES = 200;
const inclusiveDays = (a, b) => Math.round((b.getTime() - a.getTime()) / DAY) + 1;
const tokens = (q) => (q || '').split(/\s+/).filter(Boolean);
const workingDays = async () => (await getSettings()).workweek.workingDays;

export const listShifts = (includeInactive) =>
  prisma.shift.findMany({ where: includeInactive ? {} : { isActive: true }, orderBy: { startTime: 'asc' } });

export async function createShift(data, user, ip) {
  if (await prisma.shift.findUnique({ where: { code: data.code } })) throw new HttpError(409, 'A shift with this code already exists');
  const row = await prisma.shift.create({ data });
  await audit({ actorId: user.id, action: 'CREATE', entity: 'Shift', entityId: row.id, after: data, ip });
  return row;
}

export async function updateShift(id, data, user, ip) {
  const before = await prisma.shift.findUnique({ where: { id } });
  if (!before) throw new HttpError(404, 'Shift not found');
  if (data.code && data.code !== before.code && (await prisma.shift.findUnique({ where: { code: data.code } }))) {
    throw new HttpError(409, 'A shift with this code already exists');
  }
  const row = await prisma.shift.update({ where: { id }, data });
  await audit({ actorId: user.id, action: 'UPDATE', entity: 'Shift', entityId: id, before: Object.fromEntries(Object.keys(data).map((k) => [k, before[k]])), after: data, ip });
  return row;
}

// employeeId -> Set of 'YYYY-MM-DD' where the employee is scheduled off. Used by attendance.
export async function getScheduleOffMap(employeeIds, from, to) {
  const rows = await prisma.scheduleEntry.findMany({
    where: { employeeId: { in: employeeIds }, date: { gte: from, lte: to }, shiftId: null },
    select: { employeeId: true, date: true },
  });
  const map = new Map();
  for (const r of rows) {
    const set = map.get(r.employeeId) ?? new Set();
    set.add(iso(r.date));
    map.set(r.employeeId, set);
  }
  return map;
}

export async function roster(query) {
  if (query.to < query.from) throw new HttpError(400, 'End date cannot be before start date');
  if (inclusiveDays(query.from, query.to) > MAX_ROSTER_DAYS) throw new HttpError(400, `The roster shows at most ${MAX_ROSTER_DAYS} days at a time`);
  const where = { deletedAt: null, isActive: true };
  if (query.departmentId) where.departmentId = query.departmentId;
  const ts = tokens(query.q);
  if (ts.length) where.AND = ts.map((t) => ({ OR: ['firstName', 'lastName', 'employeeCode'].map((f) => ({ [f]: { contains: t, mode: 'insensitive' } })) }));

  const [emps, total] = await Promise.all([
    prisma.employee.findMany({
      where, select: { id: true, employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } },
      orderBy: { employeeCode: 'asc' }, skip: (query.page - 1) * query.limit, take: query.limit,
    }),
    prisma.employee.count({ where }),
  ]);
  const entries = await prisma.scheduleEntry.findMany({
    where: { employeeId: { in: emps.map((e) => e.id) }, date: { gte: query.from, lte: query.to } },
    include: { shift: { select: SHIFT_SELECT } },
  });
  const byKey = new Map(entries.map((e) => [`${e.employeeId}|${iso(e.date)}`, e]));
  const dates = plannedDates(query.from, query.to, ALL_DAYS, false).map((d) => iso(d));
  const items = emps.map((e) => ({
    employee: e,
    days: Object.fromEntries(dates.map((d) => {
      const en = byKey.get(`${e.id}|${d}`);
      return [d, en ? (en.shift ? { shift: en.shift } : { off: true }) : null];
    })),
  }));
  return { from: iso(query.from), to: iso(query.to), dates, items, total, page: query.page, limit: query.limit };
}

export async function assign(data, user, ip) {
  if (data.to < data.from) throw new HttpError(400, 'End date cannot be before start date');
  if (inclusiveDays(data.from, data.to) > MAX_ASSIGN_DAYS) throw new HttpError(400, 'Assignments can cover at most one year at a time');
  const ids = [...new Set(data.employeeIds)];
  if (ids.length > MAX_ASSIGN_EMPLOYEES) throw new HttpError(400, `Assign at most ${MAX_ASSIGN_EMPLOYEES} employees at once`);
  if (data.shiftId && !(await prisma.shift.findFirst({ where: { id: data.shiftId, isActive: true }, select: { id: true } }))) {
    throw new HttpError(400, 'Shift not found or inactive');
  }
  const found = await prisma.employee.findMany({ where: { id: { in: ids }, deletedAt: null }, select: { id: true } });
  if (found.length !== ids.length) throw new HttpError(400, 'Some selected employees were not found');

  const dates = plannedDates(data.from, data.to, await workingDays(), data.onlyWorkingDays);
  if (!dates.length) throw new HttpError(400, 'The selected range contains no working days');
  const shiftId = data.shiftId ?? null;
  let created = 0;
  await prisma.$transaction(async (tx) => {
    await tx.scheduleEntry.deleteMany({ where: { employeeId: { in: ids }, date: { in: dates } } });
    const rows = ids.flatMap((employeeId) => dates.map((date) => ({ employeeId, date, shiftId, createdById: user.id })));
    for (const part of chunk(rows, 1000)) created += (await tx.scheduleEntry.createMany({ data: part })).count;
  }, { timeout: 60000 });
  await audit({
    actorId: user.id, action: 'SCHEDULE_ASSIGN', entity: 'ScheduleEntry', entityId: null, ip,
    after: { employees: ids.length, from: iso(data.from), to: iso(data.to), shiftId, days: dates.length },
  });
  return { employees: ids.length, days: dates.length, entries: created };
}

export async function myRange(user, from, to) {
  if (to < from) throw new HttpError(400, 'End date cannot be before start date');
  if (inclusiveDays(from, to) > MAX_ROSTER_DAYS) throw new HttpError(400, `Show at most ${MAX_ROSTER_DAYS} days at a time`);
  const emp = await prisma.employee.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } });
  if (!emp) throw new HttpError(400, 'Your account is not linked to an employee record');
  const entries = await prisma.scheduleEntry.findMany({
    where: { employeeId: emp.id, date: { gte: from, lte: to } },
    include: { shift: { select: SHIFT_SELECT } },
    orderBy: { date: 'asc' },
  });
  return { from: iso(from), to: iso(to), days: entries.map((e) => ({ date: iso(e.date), off: !e.shift, shift: e.shift })) };
}
