import { prisma } from '../../config/db.js';
import { HttpError } from '../../middleware/error.js';
import { audit } from '../../shared/audit/audit.service.js';
import { approverUserIds } from '../../shared/approvals/approvers.js';
import { notify } from '../../shared/notifications/notification.service.js';
import { getSettings } from '../../shared/settings/settings.service.js';
import { approvedLeaveDates, publicHolidayDates } from '../leave/leave.service.js';
import { DAY, iso, todayUTC } from '../leave/leave.dates.js';
import { buildDays, deriveStatus, monthRange, summarize } from './attendance.logic.js';
import { localDateISO, minutesBetween, zonedToUtc } from './attendance.time.js';
import { getScheduleOffMap } from '../shifts/shift.service.js';
import { lateMinutesFor } from '../shifts/shift.logic.js';

const can = (user, perm) => user.permissions.includes(perm);
const DAY_START = (d) => new Date(`${d}T00:00:00.000Z`);
const MAX_PAST_DAYS = 60; // self-correction window
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

async function config() {
  const s = await getSettings();
  return { tz: s.general.timezone, workingDays: s.workweek.workingDays, stdHours: s.workweek.standardDailyHours };
}
async function myEmployee(user) {
  const emp = await prisma.employee.findFirst({ where: { userId: user.id, deletedAt: null } });
  if (!emp) throw new HttpError(400, 'Your account is not linked to an employee record');
  return emp;
}
const dayInfo = (row) => ({ ...row, date: row.date.toISOString().slice(0, 10) });
const brief = { select: { id: true, employeeCode: true, firstName: true, lastName: true, userId: true, managerId: true } };

// Recalculate worked minutes and derived status for one record (status only if not HR-set).
function settle(record, stdHours) {
  const workedMinutes = record.checkIn && record.checkOut ? minutesBetween(record.checkIn, record.checkOut) : null;
  const status = record.source === 'HR_MANUAL' ? record.status : record.checkIn && record.checkOut ? deriveStatus(workedMinutes, stdHours) : 'PRESENT';
  return { workedMinutes, status };
}

// ---------- Self check-in / check-out
export async function checkIn(user, note, ip) {
  const emp = await myEmployee(user);
  if (!emp.isActive) throw new HttpError(403, 'Inactive employees cannot record attendance');
  const { tz } = await config();
  const now = new Date();
  const date = DAY_START(localDateISO(now, tz));
  const existing = await prisma.attendance.findUnique({ where: { employeeId_date: { employeeId: emp.id, date } } });
  if (existing?.checkIn) throw new HttpError(409, existing.checkOut ? 'You have already checked in and out today' : 'You are already checked in');
  if (existing?.source === 'HR_MANUAL' && existing.checkOut) throw new HttpError(409, 'Today has already been recorded by HR');
  const schedule = await prisma.scheduleEntry.findUnique({ where: { employeeId_date: { employeeId: emp.id, date } }, include: { shift: true } });
  const lateMinutes = schedule?.shift ? lateMinutesFor(now, schedule.shift, iso(date), tz) : null;
  const row = await prisma.attendance.upsert({
    where: { employeeId_date: { employeeId: emp.id, date } },
    update: { checkIn: now, checkOut: null, workedMinutes: null, lateMinutes, status: 'PRESENT', source: 'SELF', note: note ?? existing?.note ?? null, updatedById: user.id },
    create: { employeeId: emp.id, date, checkIn: now, lateMinutes, status: 'PRESENT', source: 'SELF', note: note ?? null, createdById: user.id },
  });
  await audit({ actorId: user.id, action: 'CHECK_IN', entity: 'Attendance', entityId: row.id, after: { at: now.toISOString() }, ip });
  return dayInfo(row);
}

export async function checkOut(user, note, ip) {
  const emp = await myEmployee(user);
  const { tz, stdHours } = await config();
  const now = new Date();
  const date = DAY_START(localDateISO(now, tz));
  const existing = await prisma.attendance.findUnique({ where: { employeeId_date: { employeeId: emp.id, date } } });
  if (!existing?.checkIn) throw new HttpError(409, 'You have not checked in today');
  if (existing.checkOut) throw new HttpError(409, 'You have already checked out today');
  if (existing.source === 'HR_MANUAL') throw new HttpError(409, 'Today has been recorded by HR');
  const draft = { ...existing, checkOut: now };
  const { workedMinutes, status } = settle(draft, stdHours);
  const row = await prisma.attendance.update({ where: { id: existing.id }, data: { checkOut: now, workedMinutes, status, note: note ?? existing.note, updatedById: user.id } });
  await audit({ actorId: user.id, action: 'CHECK_OUT', entity: 'Attendance', entityId: row.id, after: { at: now.toISOString(), workedMinutes }, ip });
  return dayInfo(row);
}

export async function today(user) {
  const emp = await myEmployee(user);
  const { tz } = await config();
  const date = DAY_START(localDateISO(new Date(), tz));
  const row = await prisma.attendance.findUnique({ where: { employeeId_date: { employeeId: emp.id, date } } });
  return { date: iso(date), timezone: tz, record: row ? dayInfo(row) : null };
}

// ---------- My month (calendar view)
export async function myMonth(user, monthParam) {
  const emp = await myEmployee(user);
  const { tz, workingDays, stdHours } = await config();
  const month = monthParam ?? localDateISO(new Date(), tz).slice(0, 7);
  const { from, to } = monthRange(month);
  const [rows, holidays, leaveMap] = await Promise.all([
    prisma.attendance.findMany({ where: { employeeId: emp.id, date: { gte: from, lte: to } } }),
    publicHolidayDates(from, to),
    approvedLeaveDates([emp.id], from, to),
  ]);
  const records = new Map(rows.map((r) => [iso(r.date), r]));
  const today = localDateISO(new Date(), tz);
  const scheduledOff = (await getScheduleOffMap([emp.id], from, to)).get(emp.id) ?? new Set();
  const days = buildDays({ month, records, holidays, leave: leaveMap.get(emp.id) ?? new Set(), workingDays, todayISO: today, joiningISO: iso(emp.joiningDate), scheduledOff });
  return {
    month, timezone: tz, standardHours: stdHours,
    days: days.map((d) => ({ date: d.date, status: d.status, checkIn: d.record?.checkIn ?? null, checkOut: d.record?.checkOut ?? null, workedMinutes: d.record?.workedMinutes ?? null, source: d.record?.source ?? null })),
    summary: { ...summarize(days, today), late: days.filter((d) => (d.record?.lateMinutes ?? 0) > 0).length },
  };
}

// ---------- HR daily view
export async function dailyView(query, user) {
  const { tz, workingDays } = await config();
  const date = query.date ?? localDateISO(new Date(), tz);
  const day = DAY_START(date);
  const where = { deletedAt: null, isActive: true };
  const tokens = (query.q || '').split(/\s+/).filter(Boolean);
  if (tokens.length) where.AND = tokens.map((t) => ({ OR: ['firstName', 'lastName', 'employeeCode'].map((f) => ({ [f]: { contains: t, mode: 'insensitive' } })) }));
  const [emps, total, holidays] = await Promise.all([
    prisma.employee.findMany({ where, select: { id: true, employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } }, orderBy: { employeeCode: 'asc' }, skip: (query.page - 1) * query.limit, take: query.limit }),
    prisma.employee.count({ where }),
    publicHolidayDates(day, day),
  ]);
  const ids = emps.map((e) => e.id);
  const [records, leave, sched] = await Promise.all([
    prisma.attendance.findMany({ where: { date: day, employeeId: { in: ids } } }),
    approvedLeaveDates(ids, day, day),
    getScheduleOffMap(ids, day, day),
  ]);
  const byEmp = new Map(records.map((r) => [r.employeeId, r]));
  const isWorkday = workingDays.includes(day.getUTCDay()) && !holidays.has(date);
  const items = emps.map((e) => {
    const r = byEmp.get(e.id);
    let status = r ? r.status : null;
    if (!r) {
      if (!isWorkday) status = holidays.has(date) ? 'HOLIDAY' : 'WEEKEND';
      else if ((sched.get(e.id) ?? new Set()).has(date)) status = 'WEEKEND';
      else if ((leave.get(e.id) ?? new Set()).has(date)) status = 'LEAVE';
      else if (date < localDateISO(new Date(), tz)) status = 'ABSENT';
      else status = null; // not yet checked in
    }
    return { employee: e, status, checkIn: r?.checkIn ?? null, checkOut: r?.checkOut ?? null, workedMinutes: r?.workedMinutes ?? null, missingCheckout: !!(r?.checkIn && !r.checkOut && date < localDateISO(new Date(), tz)), source: r?.source ?? null };
  });
  return { date, timezone: tz, items, total, page: query.page, limit: query.limit, counts: summarizeCounts(items) };
}
const summarizeCounts = (items) => items.reduce((c, i) => { const k = i.status ?? 'PENDING'; c[k] = (c[k] ?? 0) + 1; return c; }, {});

// ---------- HR manual entry / correction of one record
export async function manualEntry(data, user, ip) {
  const emp = await prisma.employee.findFirst({ where: { id: data.employeeId, deletedAt: null } });
  if (!emp) throw new HttpError(404, 'Employee not found');
  const { tz, stdHours } = await config();
  const date = data.date;
  const existing = await prisma.attendance.findUnique({ where: { employeeId_date: { employeeId: emp.id, date } } });
  const checkIn = data.checkIn ? zonedToUtc(iso(date), data.checkIn, tz) : data.checkIn === null ? null : existing?.checkIn ?? null;
  const checkOut = data.checkOut ? zonedToUtc(iso(date), data.checkOut, tz) : data.checkOut === null ? null : existing?.checkOut ?? null;
  if (checkIn && checkOut && checkOut <= checkIn) throw new HttpError(400, 'Check-out must be after check-in');
  const timed = !!(checkIn && checkOut);
  // Timed entries derive status from hours unless HR chose one; otherwise HR's status is stored as given.
  const workedMinutes = timed ? minutesBetween(checkIn, checkOut) : null;
  const status = data.status ?? (timed ? deriveStatus(workedMinutes, stdHours) : checkIn ? 'PRESENT' : 'ABSENT');
  const row = await prisma.attendance.upsert({
    where: { employeeId_date: { employeeId: emp.id, date } },
    update: { checkIn, checkOut, workedMinutes, status, source: 'HR_MANUAL', note: data.note, updatedById: user.id },
    create: { employeeId: emp.id, date, checkIn, checkOut, workedMinutes, status, source: 'HR_MANUAL', note: data.note, createdById: user.id },
  });
  await audit({
    actorId: user.id, action: existing ? 'ATTENDANCE_UPDATE' : 'ATTENDANCE_CREATE', entity: 'Attendance', entityId: row.id, ip,
    before: existing ? { checkIn: existing.checkIn, checkOut: existing.checkOut, status: existing.status, source: existing.source } : null,
    after: { checkIn, checkOut, status, source: 'HR_MANUAL', note: data.note, date: iso(date) },
  });
  return dayInfo(row);
}

// ---------- Corrections (employee requests, manager/HR decides)
export async function requestCorrection(data, user, ip) {
  const emp = await myEmployee(user);
  const { tz } = await config();
  const today = todayUTC();
  if (data.date > today) throw new HttpError(400, 'Corrections cannot be requested for future dates');
  if ((today - data.date) / DAY > MAX_PAST_DAYS) throw new HttpError(400, `Corrections can only be requested within ${MAX_PAST_DAYS} days`);
  const dayISO = iso(data.date);
  const reqIn = data.requestedCheckIn ? zonedToUtc(dayISO, data.requestedCheckIn, tz) : null;
  const reqOut = data.requestedCheckOut ? zonedToUtc(dayISO, data.requestedCheckOut, tz) : null;
  if (reqIn && reqOut && reqOut <= reqIn) throw new HttpError(400, 'Check-out must be after check-in');
  const pending = await prisma.attendanceCorrection.findFirst({ where: { employeeId: emp.id, date: data.date, status: 'PENDING' } });
  if (pending) throw new HttpError(409, 'You already have a pending correction for this date');
  const row = await prisma.attendanceCorrection.create({
    data: { employeeId: emp.id, date: data.date, requestedCheckIn: reqIn, requestedCheckOut: reqOut, reason: data.reason },
  });
  await audit({ actorId: user.id, action: 'CORRECTION_REQUEST', entity: 'AttendanceCorrection', entityId: row.id, after: { date: dayISO }, ip });
  await notify(await approverUserIds(emp, 'attendance.manage'), { title: 'Attendance correction requested', body: `${emp.firstName} ${emp.lastName} asked to correct ${dayISO}.`, link: '/attendance' });
  return row;
}

async function mustCorrection(id) {
  const c = await prisma.attendanceCorrection.findUnique({ where: { id }, include: { employee: brief } });
  if (!c) throw new HttpError(404, 'Correction not found');
  return c;
}

export async function listCorrections(query, user) {
  const where = {};
  if (query.scope === 'mine') where.employeeId = (await myEmployee(user)).id;
  else if (query.scope === 'team') {
    if (!can(user, 'attendance.approve') && !can(user, 'attendance.manage')) throw new HttpError(403, 'Forbidden');
    where.employee = { managerId: (await myEmployee(user)).id };
  } else if (!can(user, 'attendance.manage')) throw new HttpError(403, 'Forbidden');
  if (query.status) where.status = query.status;
  const [items, total] = await Promise.all([
    prisma.attendanceCorrection.findMany({ where, include: { employee: brief }, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.limit, take: query.limit }),
    prisma.attendanceCorrection.count({ where }),
  ]);
  return { items, total, page: query.page, limit: query.limit };
}

export async function decideCorrection(id, approve, note, user, ip) {
  const c = await mustCorrection(id);
  if (c.status !== 'PENDING') throw new HttpError(409, `This correction is already ${c.status.toLowerCase()}`);
  if (c.employee.userId === user.id) throw new HttpError(403, 'You cannot decide your own correction');
  const me = await prisma.employee.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } });
  const isManager = can(user, 'attendance.approve') && me && c.employee.managerId === me.id;
  if (!can(user, 'attendance.manage') && !isManager) throw new HttpError(403, 'Only the reporting manager or HR can decide this correction');
  if (!approve && (!note || note.length < 3)) throw new HttpError(400, 'Please give a reason for rejecting the correction');

  const { stdHours } = await config();
  const dayStart = c.date;
  await prisma.$transaction(async (tx) => {
    await tx.attendanceCorrection.update({ where: { id }, data: { status: approve ? 'APPROVED' : 'REJECTED', decidedById: user.id, decidedAt: new Date(), decisionNote: note || null } });
    if (approve) {
      const existing = await tx.attendance.findUnique({ where: { employeeId_date: { employeeId: c.employeeId, date: dayStart } } });
      const checkIn = c.requestedCheckIn ?? existing?.checkIn ?? null;
      const checkOut = c.requestedCheckOut ?? existing?.checkOut ?? null;
      if (checkIn && checkOut && checkOut <= checkIn) throw new HttpError(400, 'Corrected check-out must be after check-in');
      const { workedMinutes, status } = settle({ checkIn, checkOut, source: 'CORRECTION', status: existing?.status ?? 'PRESENT' }, stdHours);
      await tx.attendance.upsert({
        where: { employeeId_date: { employeeId: c.employeeId, date: dayStart } },
        update: { checkIn, checkOut, workedMinutes, status, source: 'CORRECTION', note: c.reason, updatedById: user.id },
        create: { employeeId: c.employeeId, date: dayStart, checkIn, checkOut, workedMinutes, status, source: 'CORRECTION', note: c.reason, createdById: user.id },
      });
    }
  });
  await audit({ actorId: user.id, action: approve ? 'CORRECTION_APPROVE' : 'CORRECTION_REJECT', entity: 'AttendanceCorrection', entityId: id, after: { note: note || null }, ip });
  await notify([c.employee.userId], {
    title: `Attendance correction ${approve ? 'approved' : 'rejected'}`,
    body: `Your correction for ${iso(dayStart)} was ${approve ? 'approved' : 'rejected'}.${note ? ` Note: ${note}` : ''}`,
    link: '/attendance',
  });
  return { ok: true };
}

// ---------- Monthly report (HR)
export async function monthlyReport(query) {
  const { tz, workingDays, stdHours } = await config();
  const { from, to } = monthRange(query.month);
  const where = { deletedAt: null, isActive: true };
  if (query.departmentId) where.departmentId = query.departmentId;
  const tokens = (query.q || '').split(/\s+/).filter(Boolean);
  if (tokens.length) where.AND = tokens.map((t) => ({ OR: ['firstName', 'lastName', 'employeeCode'].map((f) => ({ [f]: { contains: t, mode: 'insensitive' } })) }));
  const [emps, total] = await Promise.all([
    prisma.employee.findMany({ where, select: { id: true, employeeCode: true, firstName: true, lastName: true, joiningDate: true, department: { select: { name: true } } }, orderBy: { employeeCode: 'asc' }, skip: (query.page - 1) * query.limit, take: query.limit }),
    prisma.employee.count({ where }),
  ]);
  const ids = emps.map((e) => e.id);
  const [rows, holidays, leaveMap] = await Promise.all([
    prisma.attendance.findMany({ where: { employeeId: { in: ids }, date: { gte: from, lte: to } } }),
    publicHolidayDates(from, to),
    approvedLeaveDates(ids, from, to),
  ]);
  const today = localDateISO(new Date(), tz);
  const schedOff = await getScheduleOffMap(ids, from, to);
  const byEmp = new Map(ids.map((id) => [id, new Map()]));
  for (const r of rows) byEmp.get(r.employeeId).set(iso(r.date), r);
  const items = emps.map((e) => {
    const days = buildDays({ month: query.month, records: byEmp.get(e.id), holidays, leave: leaveMap.get(e.id) ?? new Set(), workingDays, todayISO: today, joiningISO: iso(e.joiningDate), scheduledOff: schedOff.get(e.id) ?? new Set() });
    return { employee: { id: e.id, employeeCode: e.employeeCode, firstName: e.firstName, lastName: e.lastName, department: e.department }, ...summarize(days, today) };
  });
  return { month: query.month, timezone: tz, standardHours: stdHours, items, total, page: query.page, limit: query.limit };
}

// CSV for the whole month (all matching employees, not just one page)
export async function monthlyCsv(query) {
  const all = await monthlyReport({ ...query, page: 1, limit: 200 });
  const pages = Math.ceil(all.total / 200);
  let items = all.items;
  for (let p = 2; p <= pages; p += 1) items = items.concat((await monthlyReport({ ...query, page: p, limit: 200 })).items);
  const head = ['Employee ID', 'Name', 'Department', 'Present', 'Half day', 'Absent', 'Leave', 'Holiday', 'Week off', 'Worked hours', 'Missing checkout'];
  const esc = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = items.map((i) => [
    i.employee.employeeCode, `${i.employee.firstName} ${i.employee.lastName}`, i.employee.department?.name ?? '',
    i.present, i.halfDay, i.absent, i.leave, i.holidays, i.weekOffs, (i.workedMinutes / 60).toFixed(2), i.missingCheckout,
  ].map(esc).join(','));
  return [head.join(','), ...lines].join('\n');
}
