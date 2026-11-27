import { prisma } from '../../config/db.js';
import { getSettings } from '../../shared/settings/settings.service.js';
import { localDateISO } from '../attendance/attendance.time.js';
import { DAY, toDate } from '../leave/leave.dates.js';
import { unreadAnnouncementCount } from '../announcements/announcement.service.js';
import { daysUntil, nextOccurrence, yearsOn } from './dashboard.logic.js';

const can = (user, perm) => user.permissions.includes(perm);
const fullName = (e) => `${e.firstName} ${e.lastName}`;

// One request builds the whole home screen. Each section is included only when the viewer may see it.
export async function dashboard(user) {
  const { general, workweek } = await getSettings();
  const today = toDate(localDateISO(new Date(), general.timezone));
  const me = await prisma.employee.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true, firstName: true, lastName: true } });

  const out = {
    greeting: me ? me.firstName : user.email.split('@')[0],
    date: today.toISOString().slice(0, 10),
    timezone: general.timezone,
    unreadAnnouncements: await unreadAnnouncementCount(user.id),
    upcomingHolidays: await prisma.holiday.findMany({
      where: { date: { gte: today, lte: new Date(today.getTime() + 60 * DAY) } },
      orderBy: { date: 'asc' }, take: 5, select: { name: true, date: true, isOptional: true },
    }),
  };

  if (me) {
    const rec = await prisma.attendance.findUnique({ where: { employeeId_date: { employeeId: me.id, date: today } }, select: { checkIn: true, checkOut: true } });
    out.me = {
      checkedIn: !!rec?.checkIn,
      checkedOut: !!rec?.checkOut,
      myPendingLeave: await prisma.leaveRequest.count({ where: { employeeId: me.id, status: 'PENDING' } }),
    };
  }

  const approvals = {};
  if (me && can(user, 'leave.approve')) approvals.leave = await prisma.leaveRequest.count({ where: { status: 'PENDING', employee: { managerId: me.id } } });
  if (me && can(user, 'attendance.approve')) approvals.corrections = await prisma.attendanceCorrection.count({ where: { status: 'PENDING', employee: { managerId: me.id } } });
  if (can(user, 'leave.manage')) approvals.leaveAll = await prisma.leaveRequest.count({ where: { status: 'PENDING' } });
  if (can(user, 'attendance.manage')) approvals.correctionsAll = await prisma.attendanceCorrection.count({ where: { status: 'PENDING' } });
  if (me && can(user, 'expenses.approve')) approvals.expenses = await prisma.expenseClaim.count({ where: { status: 'SUBMITTED', employee: { managerId: me.id } } });
  if (can(user, 'expenses.manage')) approvals.expensesAll = await prisma.expenseClaim.count({ where: { status: 'SUBMITTED' } });
  if (Object.keys(approvals).length) out.approvals = approvals;

  if (can(user, 'employees.read')) {
    const active = await prisma.employee.findMany({
      where: { deletedAt: null, isActive: true },
      select: { firstName: true, lastName: true, employeeCode: true, joiningDate: true, category: true, department: { select: { name: true } } },
    });
    const depts = new Map();
    const categories = {};
    for (const e of active) {
      const k = e.department?.name ?? 'Unassigned';
      depts.set(k, (depts.get(k) ?? 0) + 1);
      categories[e.category] = (categories[e.category] ?? 0) + 1;
    }
    const since = today.getTime() - 30 * DAY;
    const anniversaries = active
      .map((e) => ({ e, occ: nextOccurrence(e.joiningDate.getUTCMonth() + 1, e.joiningDate.getUTCDate(), today) }))
      .filter(({ e, occ }) => yearsOn(e.joiningDate, occ) >= 1 && daysUntil(occ, today) <= 30)
      .sort((a, b) => a.occ - b.occ)
      .slice(0, 5)
      .map(({ e, occ }) => ({ name: fullName(e), employeeCode: e.employeeCode, date: occ, years: yearsOn(e.joiningDate, occ) }));
    out.company = {
      headcount: active.length,
      joinedLast30Days: active.filter((e) => e.joiningDate.getTime() >= since).length,
      departments: [...depts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
      categories,
      anniversaries,
    };
  }

  if (can(user, 'attendance.read') || can(user, 'attendance.manage')) {
    const holidayToday = await prisma.holiday.findFirst({ where: { date: today, isOptional: false } });
    if (!workweek.workingDays.includes(today.getUTCDay()) || holidayToday) {
      out.attendance = { workingDay: false };
    } else {
      const [active, recs, onLeave] = await Promise.all([
        prisma.employee.count({ where: { deletedAt: null, isActive: true } }),
        prisma.attendance.findMany({ where: { date: today, employee: { deletedAt: null, isActive: true } }, select: { checkIn: true, checkOut: true } }),
        prisma.leaveRequest.count({ where: { status: 'APPROVED', startDate: { lte: today }, endDate: { gte: today }, employee: { deletedAt: null, isActive: true } } }),
      ]);
      const checkedIn = recs.filter((r) => r.checkIn).length;
      out.attendance = {
        workingDay: true, active, checkedIn, checkedOut: recs.filter((r) => r.checkOut).length,
        onLeave, notCheckedIn: Math.max(0, active - checkedIn - onLeave),
      };
    }
  }

  if (can(user, 'audit.read')) {
    const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 10, select: { action: true, entity: true, createdAt: true, actorId: true } });
    const ids = [...new Set(logs.map((l) => l.actorId).filter(Boolean))];
    const emails = Object.fromEntries((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, email: true } })).map((u) => [u.id, u.email]));
    out.recentActivity = logs.map((l) => ({ action: l.action, entity: l.entity, at: l.createdAt, actor: emails[l.actorId] ?? 'System' }));
  }

  return out;
}
