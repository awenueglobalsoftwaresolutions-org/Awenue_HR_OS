import { prisma } from '../../config/db.js';
import { getSettings } from '../../shared/settings/settings.service.js';
import { localDateISO } from '../attendance/attendance.time.js';
import { DAY, leaveYearOf, toDate } from '../leave/leave.dates.js';
import { unreadAnnouncementCount } from '../announcements/announcement.service.js';
import { daysUntil, nextOccurrence, yearsOn } from './dashboard.logic.js';

const can = (user, perm) => user.permissions.includes(perm);
const fullName = (e) => `${e.firstName} ${e.lastName}`;

// One failing section must not take the whole home screen down. The error is logged with the section name.
async function part(label, fn) {
  try {
    return await fn();
  } catch (err) {
    console.error(`[dashboard] ${label} failed: ${err.message}`);
    return undefined;
  }
}

async function whosOut(today) {
  const rows = await prisma.leaveRequest.findMany({
    where: { status: 'APPROVED', startDate: { lte: today }, endDate: { gte: today }, employee: { deletedAt: null, isActive: true } },
    select: { employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true, department: { select: { name: true } } } } },
    orderBy: { startDate: 'asc' }, take: 50,
  });
  return {
    count: rows.length,
    people: rows.slice(0, 12).map((r) => ({ id: r.employee.id, name: fullName(r.employee), department: r.employee.department?.name ?? null, employeeCode: r.employee.employeeCode })),
  };
}

export async function dashboard(user) {
  const { general, workweek } = await getSettings();
  const today = toDate(localDateISO(new Date(), general.timezone));
  const year = leaveYearOf(today, general.fiscalYearStartMonth);
  const me = await prisma.employee.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true, firstName: true, lastName: true } });

  const out = {
    greeting: me ? me.firstName : user.email.split('@')[0],
    date: today.toISOString().slice(0, 10),
    timezone: general.timezone,
    unreadAnnouncements: (await part('announcements', () => unreadAnnouncementCount(user.id))) ?? 0,
    upcomingHolidays: (await part('holidays', () => prisma.holiday.findMany({
      where: { date: { gte: today, lte: new Date(today.getTime() + 60 * DAY) } },
      orderBy: { date: 'asc' }, take: 5, select: { name: true, date: true, isOptional: true },
    }))) ?? [],
    whosOut: (await part('who is out', () => whosOut(today))) ?? { count: 0, people: [] },
  };

  if (me) {
    out.me = await part('my day', async () => {
      const [rec, sched, pending, balances] = await Promise.all([
        prisma.attendance.findUnique({ where: { employeeId_date: { employeeId: me.id, date: today } }, select: { checkIn: true, checkOut: true, workedMinutes: true, lateMinutes: true } }),
        prisma.scheduleEntry.findUnique({ where: { employeeId_date: { employeeId: me.id, date: today } }, include: { shift: { select: { name: true, code: true, startTime: true, endTime: true } } } }),
        prisma.leaveRequest.count({ where: { employeeId: me.id, status: 'PENDING' } }),
        prisma.leaveBalance.findMany({ where: { employeeId: me.id, year, leaveType: { isActive: true, isPaid: true } }, select: { allocated: true, used: true } }),
      ]);
      return {
        checkedIn: !!rec?.checkIn, checkedOut: !!rec?.checkOut, checkInAt: rec?.checkIn ?? null, checkOutAt: rec?.checkOut ?? null,
        workedMinutes: rec?.workedMinutes ?? null, late: (rec?.lateMinutes ?? 0) > 0,
        shift: sched?.shift ?? null, weekOff: !!sched && !sched.shift,
        myPendingLeave: pending,
        leaveDaysLeft: balances.reduce((s, b) => s + (b.allocated - b.used), 0),
        leaveBalancesReady: balances.length > 0,
      };
    });
  }

  const approvals = await part('approvals', async () => {
    const a = {};
    if (me && can(user, 'leave.approve')) a.leave = await prisma.leaveRequest.count({ where: { status: 'PENDING', employee: { managerId: me.id } } });
    if (me && can(user, 'attendance.approve')) a.corrections = await prisma.attendanceCorrection.count({ where: { status: 'PENDING', employee: { managerId: me.id } } });
    if (me && can(user, 'expenses.approve')) a.expenses = await prisma.expenseClaim.count({ where: { status: 'SUBMITTED', employee: { managerId: me.id } } });
    if (can(user, 'leave.manage')) a.leaveAll = await prisma.leaveRequest.count({ where: { status: 'PENDING' } });
    if (can(user, 'attendance.manage')) a.correctionsAll = await prisma.attendanceCorrection.count({ where: { status: 'PENDING' } });
    if (can(user, 'expenses.manage')) {
      a.expensesAll = await prisma.expenseClaim.count({ where: { status: 'SUBMITTED' } });
      a.expensesToPay = await prisma.expenseClaim.count({ where: { status: 'APPROVED' } });
    }
    return a;
  });
  if (approvals && Object.keys(approvals).length) out.approvals = approvals;

  if (can(user, 'employees.read')) {
    out.company = await part('company', async () => {
      const active = await prisma.employee.findMany({
        where: { deletedAt: null, isActive: true },
        select: { id: true, firstName: true, lastName: true, employeeCode: true, joiningDate: true, category: true, department: { select: { name: true } } },
      });
      const depts = new Map();
      const categories = {};
      for (const e of active) {
        const k = e.department?.name ?? 'Unassigned';
        depts.set(k, (depts.get(k) ?? 0) + 1);
        categories[e.category] = (categories[e.category] ?? 0) + 1;
      }
      const since = today.getTime() - 30 * DAY;
      const recent = active.filter((e) => e.joiningDate.getTime() >= since).sort((a, b) => b.joiningDate - a.joiningDate);
      const anniversaries = active
        .map((e) => ({ e, occ: nextOccurrence(e.joiningDate.getUTCMonth() + 1, e.joiningDate.getUTCDate(), today) }))
        .filter(({ e, occ }) => yearsOn(e.joiningDate, occ) >= 1 && daysUntil(occ, today) <= 30)
        .sort((a, b) => a.occ - b.occ).slice(0, 5)
        .map(({ e, occ }) => ({ id: e.id, name: fullName(e), employeeCode: e.employeeCode, date: occ, years: yearsOn(e.joiningDate, occ) }));
      return {
        headcount: active.length,
        joinedLast30Days: recent.length,
        newJoiners: recent.slice(0, 5).map((e) => ({ id: e.id, name: fullName(e), department: e.department?.name ?? null, joiningDate: e.joiningDate })),
        departments: [...depts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
        categories,
        anniversaries,
      };
    });
  }

  if (can(user, 'attendance.read') || can(user, 'attendance.manage')) {
    out.attendance = await part('attendance', async () => {
      const holidayToday = await prisma.holiday.findFirst({ where: { date: today, isOptional: false } });
      if (!workweek.workingDays.includes(today.getUTCDay()) || holidayToday) return { workingDay: false };
      const [active, recs, onLeave] = await Promise.all([
        prisma.employee.count({ where: { deletedAt: null, isActive: true } }),
        prisma.attendance.findMany({ where: { date: today, employee: { deletedAt: null, isActive: true } }, select: { checkIn: true, checkOut: true, lateMinutes: true } }),
        prisma.leaveRequest.count({ where: { status: 'APPROVED', startDate: { lte: today }, endDate: { gte: today }, employee: { deletedAt: null, isActive: true } } }),
      ]);
      const checkedIn = recs.filter((r) => r.checkIn).length;
      return {
        workingDay: true, active, checkedIn,
        checkedOut: recs.filter((r) => r.checkOut).length,
        late: recs.filter((r) => (r.lateMinutes ?? 0) > 0).length,
        onLeave,
        notCheckedIn: Math.max(0, active - checkedIn - onLeave),
      };
    });
  }

  if (can(user, 'recruitment.read')) {
    out.recruitment = await part('recruitment', async () => ({
      openPositions: await prisma.jobOpening.count({ where: { status: 'OPEN' } }),
      inPipeline: await prisma.application.count({ where: { stage: { in: ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER'] } } }),
    }));
  }

  if (can(user, 'audit.read')) {
    out.recentActivity = await part('activity', async () => {
      const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 8, select: { action: true, entity: true, createdAt: true, actorId: true } });
      const ids = [...new Set(logs.map((l) => l.actorId).filter(Boolean))];
      const emails = Object.fromEntries((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, email: true } })).map((u) => [u.id, u.email]));
      return logs.map((l) => ({ action: l.action, entity: l.entity, at: l.createdAt, actor: emails[l.actorId] ?? 'System' }));
    });
  }

  return out;
}

export const overview = dashboard;
