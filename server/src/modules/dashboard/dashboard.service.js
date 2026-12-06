import { prisma } from '../../config/db.js';
import { getSettings } from '../../shared/settings/settings.service.js';
import { localDateISO } from '../attendance/attendance.time.js';
import { myMonth as myAttendanceMonth } from '../attendance/attendance.service.js';
import { DAY, toDate } from '../leave/leave.dates.js';
import { myBalances as myLeaveBalances } from '../leave/leave.service.js';
import { feed as announcementFeed, unreadAnnouncementCount } from '../announcements/announcement.service.js';
import { daysUntil, nextOccurrence, yearsOn } from './dashboard.logic.js';

const can = (user, perm) => user.permissions.includes(perm);
const fullName = (e) => `${e.firstName} ${e.lastName}`;

// One request builds the home screen. Each section is included only when the viewer may see it.
export async function dashboard(user, { rangeDays = 30 } = {}) {
  const { general, workweek } = await getSettings();
  const today = toDate(localDateISO(new Date(), general.timezone));
  const me = await prisma.employee.findFirst({
    where: { userId: user.id, deletedAt: null },
    select: {
      id: true,
      employeeCode: true,
      firstName: true,
      lastName: true,
      workEmail: true,
      phone: true,
      joiningDate: true,
      department: { select: { name: true } },
      designation: { select: { title: true } },
      team: { select: { name: true } },
      location: { select: { name: true } },
      manager: { select: { firstName: true, lastName: true } },
    },
  });

  const [unreadAnnouncements, unreadNotifications, notifications, upcomingHolidays] = await Promise.all([
    can(user, 'announcements.read') ? unreadAnnouncementCount(user.id) : Promise.resolve(0),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    prisma.notification.findMany({
      where: { userId: user.id, readAt: null },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { id: true, title: true, body: true, link: true, createdAt: true },
    }),
    prisma.holiday.findMany({
      where: { date: { gte: today, lte: new Date(today.getTime() + 60 * DAY) } },
      orderBy: { date: 'asc' },
      take: 6,
      select: { name: true, date: true, isOptional: true },
    }),
  ]);

  let recentAnnouncements = [];
  if (can(user, 'announcements.read')) {
    try {
      const f = await announcementFeed(user.id, { page: 1, limit: 3 });
      recentAnnouncements = (f.items || []).map((a) => ({
        id: a.id,
        title: a.title,
        body: a.body,
        pinned: a.pinned,
        requiresAck: a.requiresAck,
        acknowledged: a.acknowledged,
        read: a.read,
        publishedAt: a.publishedAt,
      }));
    } catch {
      recentAnnouncements = [];
    }
  }

  const out = {
    greeting: me ? me.firstName : user.email.split('@')[0],
    role: user.role,
    date: today.toISOString().slice(0, 10),
    timezone: general.timezone,
    rangeDays,
    unreadAnnouncements,
    unreadNotifications,
    notifications,
    recentAnnouncements,
    upcomingHolidays,
  };

  if (me) {
    const [rec, sched, myPendingLeave, recentLeaveRequests, myPendingCorrections, myExpenseClaims, myDocumentsCount, recentDocuments, myOnboardingItems] = await Promise.all([
      prisma.attendance.findUnique({
        where: { employeeId_date: { employeeId: me.id, date: today } },
        select: { checkIn: true, checkOut: true, workedMinutes: true, lateMinutes: true, source: true },
      }),
      prisma.scheduleEntry.findUnique({
        where: { employeeId_date: { employeeId: me.id, date: today } },
        include: { shift: { select: { name: true, code: true, startTime: true, endTime: true } } },
      }),
      prisma.leaveRequest.count({ where: { employeeId: me.id, status: 'PENDING' } }),
      prisma.leaveRequest.findMany({
        where: { employeeId: me.id },
        orderBy: { createdAt: 'desc' },
        take: 4,
        select: { id: true, startDate: true, endDate: true, days: true, status: true, leaveType: { select: { name: true, code: true } } },
      }),
      prisma.attendanceCorrection.count({ where: { employeeId: me.id, status: 'PENDING' } }),
      prisma.expenseClaim.count({ where: { employeeId: me.id, status: { in: ['DRAFT', 'SUBMITTED'] } } }),
      prisma.document.count({ where: { employeeId: me.id, deletedAt: null } }),
      prisma.document.findMany({
        where: { employeeId: me.id, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        take: 3,
        select: { id: true, title: true, category: true, fileName: true, expiresOn: true, createdAt: true },
      }),
      prisma.onboardingItem.findMany({
        where: { ownerUserId: user.id, status: 'PENDING', plan: { status: 'IN_PROGRESS' } },
        orderBy: { dueDate: 'asc' },
        take: 5,
        select: {
          id: true,
          title: true,
          category: true,
          dueDate: true,
          plan: { select: { employee: { select: { firstName: true, lastName: true } } } },
        },
      }),
    ]);

    let monthSummary = null;
    if (can(user, 'attendance.self')) {
      try {
        const m = await myAttendanceMonth(user);
        monthSummary = m.summary;
      } catch {
        monthSummary = null;
      }
    }

    let leaveBalances = null;
    if (can(user, 'leave.self')) {
      try {
        leaveBalances = await myLeaveBalances(user);
      } catch {
        leaveBalances = null;
      }
    }

    out.me = {
      checkedIn: !!rec?.checkIn,
      checkedOut: !!rec?.checkOut,
      checkIn: rec?.checkIn ?? null,
      checkOut: rec?.checkOut ?? null,
      workedMinutes: rec?.workedMinutes ?? null,
      lateMinutes: rec?.lateMinutes ?? null,
      source: rec?.source ?? null,
      shift: sched ? (sched.shift ? sched.shift : { off: true }) : null,
      myPendingLeave,
      recentLeaveRequests,
      myPendingCorrections,
      myExpenseClaims,
      myDocumentsCount,
      recentDocuments,
      monthSummary,
      leaveBalances,
      myTasks: myOnboardingItems.map((t) => ({
        id: t.id,
        title: t.title,
        category: t.category,
        dueDate: t.dueDate,
        overdue: t.dueDate < today,
        employeeName: fullName(t.plan.employee),
      })),
      profile: {
        id: me.id,
        employeeCode: me.employeeCode,
        name: fullName(me),
        firstName: me.firstName,
        lastName: me.lastName,
        workEmail: me.workEmail,
        phone: me.phone,
        joiningDate: me.joiningDate,
        department: me.department?.name ?? null,
        designation: me.designation?.title ?? null,
        team: me.team?.name ?? null,
        location: me.location?.name ?? null,
        manager: me.manager ? fullName(me.manager) : null,
      },
    };
  }

  const approvals = {};
  if (me && can(user, 'leave.approve')) approvals.leave = await prisma.leaveRequest.count({ where: { status: 'PENDING', employee: { managerId: me.id } } });
  if (me && can(user, 'attendance.approve')) approvals.corrections = await prisma.attendanceCorrection.count({ where: { status: 'PENDING', employee: { managerId: me.id } } });
  if (can(user, 'leave.manage')) approvals.leaveAll = await prisma.leaveRequest.count({ where: { status: 'PENDING' } });
  if (can(user, 'attendance.manage')) approvals.correctionsAll = await prisma.attendanceCorrection.count({ where: { status: 'PENDING' } });
  if (me && can(user, 'expenses.approve')) approvals.expenses = await prisma.expenseClaim.count({ where: { status: 'SUBMITTED', employee: { managerId: me.id } } });
  if (can(user, 'expenses.manage')) approvals.expensesAll = await prisma.expenseClaim.count({ where: { status: 'SUBMITTED' } });

  if (Object.keys(approvals).length) {
    const leaveScopeWhere = can(user, 'leave.manage')
      ? { status: 'PENDING' }
      : (me && can(user, 'leave.approve') ? { status: 'PENDING', employee: { managerId: me.id } } : null);
    const corrScopeWhere = can(user, 'attendance.manage')
      ? { status: 'PENDING' }
      : (me && can(user, 'attendance.approve') ? { status: 'PENDING', employee: { managerId: me.id } } : null);
    const expScopeWhere = can(user, 'expenses.manage')
      ? { status: 'SUBMITTED' }
      : (me && can(user, 'expenses.approve') ? { status: 'SUBMITTED', employee: { managerId: me.id } } : null);

    const [pendingLeaveItems, pendingCorrectionItems, pendingExpenseItems] = await Promise.all([
      leaveScopeWhere
        ? prisma.leaveRequest.findMany({
          where: leaveScopeWhere,
          orderBy: { createdAt: 'asc' },
          take: 4,
          select: { id: true, startDate: true, endDate: true, days: true, leaveType: { select: { name: true } }, employee: { select: { firstName: true, lastName: true, employeeCode: true } } },
        })
        : Promise.resolve([]),
      corrScopeWhere
        ? prisma.attendanceCorrection.findMany({
          where: corrScopeWhere,
          orderBy: { createdAt: 'asc' },
          take: 3,
          select: { id: true, date: true, reason: true, employee: { select: { firstName: true, lastName: true, employeeCode: true } } },
        })
        : Promise.resolve([]),
      expScopeWhere
        ? prisma.expenseClaim.findMany({
          where: expScopeWhere,
          orderBy: { submittedAt: 'asc' },
          take: 3,
          select: { id: true, claimNo: true, title: true, totalMinor: true, employee: { select: { firstName: true, lastName: true } } },
        })
        : Promise.resolve([]),
    ]);

    out.approvals = {
      ...approvals,
      pendingLeaveItems: pendingLeaveItems.map((r) => ({ id: r.id, employee: fullName(r.employee), code: r.employee.employeeCode, type: r.leaveType.name, days: r.days, startDate: r.startDate, endDate: r.endDate })),
      pendingCorrectionItems: pendingCorrectionItems.map((c) => ({ id: c.id, employee: fullName(c.employee), code: c.employee.employeeCode, date: c.date, reason: c.reason })),
      pendingExpenseItems: pendingExpenseItems.map((e) => ({ id: e.id, claimNo: e.claimNo, title: e.title, totalMinor: e.totalMinor, employee: fullName(e.employee) })),
    };
  }

  if (can(user, 'employees.read')) {
    const [active, inactiveCount] = await Promise.all([
      prisma.employee.findMany({
        where: { deletedAt: null, isActive: true },
        select: { id: true, firstName: true, lastName: true, employeeCode: true, joiningDate: true, category: true, department: { select: { name: true } }, designation: { select: { title: true } } },
      }),
      prisma.employee.count({ where: { deletedAt: null, isActive: false } }),
    ]);
    const depts = new Map();
    const categories = {};
    for (const e of active) {
      const k = e.department?.name ?? 'Unassigned';
      depts.set(k, (depts.get(k) ?? 0) + 1);
      categories[e.category] = (categories[e.category] ?? 0) + 1;
    }
    const since = today.getTime() - rangeDays * DAY;
    const recentHires = active
      .filter((e) => e.joiningDate.getTime() >= since)
      .sort((a, b) => b.joiningDate - a.joiningDate)
      .slice(0, 5)
      .map((e) => ({ id: e.id, name: fullName(e), employeeCode: e.employeeCode, joiningDate: e.joiningDate, department: e.department?.name ?? null, designation: e.designation?.title ?? null }));
    const anniversaries = active
      .map((e) => ({ e, occ: nextOccurrence(e.joiningDate.getUTCMonth() + 1, e.joiningDate.getUTCDate(), today) }))
      .filter(({ e, occ }) => yearsOn(e.joiningDate, occ) >= 1 && daysUntil(occ, today) <= 30)
      .sort((a, b) => a.occ - b.occ)
      .slice(0, 5)
      .map(({ e, occ }) => ({ name: fullName(e), employeeCode: e.employeeCode, date: occ, years: yearsOn(e.joiningDate, occ) }));

    out.company = {
      headcount: active.length,
      inactiveCount,
      joinedLast30Days: recentHires.length,
      joinedInRange: active.filter((e) => e.joiningDate.getTime() >= since).length,
      recentHires,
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
        prisma.attendance.findMany({ where: { date: today, employee: { deletedAt: null, isActive: true } }, select: { checkIn: true, checkOut: true, lateMinutes: true } }),
        prisma.leaveRequest.count({ where: { status: 'APPROVED', startDate: { lte: today }, endDate: { gte: today }, employee: { deletedAt: null, isActive: true } } }),
      ]);
      const checkedIn = recs.filter((r) => r.checkIn).length;
      out.attendance = {
        workingDay: true,
        active,
        checkedIn,
        checkedOut: recs.filter((r) => r.checkOut).length,
        lateToday: recs.filter((r) => (r.lateMinutes ?? 0) > 0).length,
        onLeave,
        notCheckedIn: Math.max(0, active - checkedIn - onLeave),
      };
    }
  }

  if (can(user, 'recruitment.read') || can(user, 'recruitment.manage')) {
    const [openings, stageGroups, upcomingInterviewsCount] = await Promise.all([
      prisma.jobOpening.findMany({
        where: { status: 'OPEN' },
        orderBy: { createdAt: 'desc' },
        select: { id: true, title: true, openings: true, filledCount: true, employmentType: true },
      }),
      prisma.application.groupBy({ by: ['stage'], _count: { _all: true } }),
      prisma.interview.count({ where: { result: 'PENDING', scheduledAt: { gte: today } } }),
    ]);
    const stageCounts = Object.fromEntries(stageGroups.map((s) => [s.stage, s._count._all]));
    out.recruitment = {
      openingsCount: openings.length,
      totalOpenPositions: openings.reduce((s, o) => s + Math.max(0, o.openings - o.filledCount), 0),
      filledPositions: openings.reduce((s, o) => s + o.filledCount, 0),
      stageCounts,
      upcomingInterviewsCount,
      topOpenings: openings.slice(0, 4),
    };
  }

  if (can(user, 'onboarding.manage')) {
    const [activePlans, completedPlans, overdueItemsCount, pendingItemsCount] = await Promise.all([
      prisma.onboardingPlan.findMany({
        where: { status: 'IN_PROGRESS' },
        orderBy: { createdAt: 'desc' },
        take: 4,
        include: {
          employee: { select: { firstName: true, lastName: true, employeeCode: true } },
          template: { select: { name: true } },
          items: { select: { status: true } },
        },
      }),
      prisma.onboardingPlan.count({ where: { status: 'COMPLETED' } }),
      prisma.onboardingItem.count({ where: { status: 'PENDING', dueDate: { lt: today }, plan: { status: 'IN_PROGRESS' } } }),
      prisma.onboardingItem.count({ where: { status: 'PENDING', plan: { status: 'IN_PROGRESS' } } }),
    ]);
    out.onboarding = {
      activeCount: activePlans.length,
      completedCount: completedPlans,
      overdueItemsCount,
      pendingItemsCount,
      plans: activePlans.map((p) => {
        const total = p.items.length;
        const done = p.items.filter((i) => i.status === 'DONE' || i.status === 'SKIPPED').length;
        return {
          id: p.id,
          employee: fullName(p.employee),
          code: p.employee.employeeCode,
          template: p.template.name,
          percent: total ? Math.round((done / total) * 100) : 0,
        };
      }),
    };
  }

  if (can(user, 'documents.manage')) {
    out.expiringDocumentsCount = await prisma.document.count({
      where: {
        deletedAt: null,
        expiresOn: { gte: today, lte: new Date(today.getTime() + 30 * DAY) },
      },
    });
  }

  if (can(user, 'audit.read')) {
    const logs = await prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { action: true, entity: true, createdAt: true, actorId: true },
    });
    const ids = [...new Set(logs.map((l) => l.actorId).filter(Boolean))];
    const emails = Object.fromEntries((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, email: true } })).map((u) => [u.id, u.email]));
    out.recentActivity = logs.map((l) => ({ action: l.action, entity: l.entity, at: l.createdAt, actor: emails[l.actorId] ?? 'System' }));
  }

  return out;
}

export const overview = dashboard;
