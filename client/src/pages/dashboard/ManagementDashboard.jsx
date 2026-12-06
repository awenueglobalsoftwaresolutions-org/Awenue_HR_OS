import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileWarning,
  Megaphone,
  Plus,
  Receipt,
  SlidersHorizontal,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../lib/auth.jsx';
import { categoryLabel, fmtDate } from '../../lib/constants.js';
import Badge from '../../components/common/Badge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import { CustomizeModal, DashboardPanel, KpiCard, useDashboardPrefs } from './dashboardWidgets.jsx';

const DEFAULT_SECTIONS = [
  { id: 'approvals', label: 'Approvals & pending tasks', description: 'Leave, attendance corrections, and expense queues' },
  { id: 'attendance', label: 'Attendance monitoring', description: 'Live check-ins, late arrivals, and absences today' },
  { id: 'departments', label: 'Department statistics & workforce mix', description: 'Headcount breakdown by department and category' },
  { id: 'recruitment', label: 'Recruitment overview', description: 'Open roles, candidate funnel, and interviews' },
  { id: 'lifecycle', label: 'Employee lifecycle & onboarding', description: 'Recent joiners, active onboarding plans, expiring docs' },
  { id: 'payroll', label: 'Payroll processing status', description: 'Payroll module readiness and cycle status' },
  { id: 'events', label: 'Notifications, holidays & org events', description: 'HR alerts, holidays, work anniversaries, and audit log' },
].map((s) => ({ ...s, visible: true }));

const STAGE_LABEL = [
  ['APPLIED', 'Applied', 'bg-ink-400'],
  ['SCREENING', 'Screening', 'bg-sky-500'],
  ['INTERVIEW', 'Interview', 'bg-brand-500'],
  ['OFFER', 'Offer', 'bg-amber-500'],
  ['HIRED', 'Hired', 'bg-emerald-500'],
];

const rupees = (minor) => `₹${(minor / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

export default function ManagementDashboard({ data, range, onRangeChange, headerExtra }) {
  const { user, can } = useAuth();
  const [customizing, setCustomizing] = useState(false);
  const { sections, save, reset } = useDashboardPrefs(`awenue_dash_mgmt_${user.id}`, DEFAULT_SECTIONS);

  const a = data.approvals ?? {};
  const leavePending = Math.max(a.leave ?? 0, a.leaveAll ?? 0);
  const corrPending = Math.max(a.corrections ?? 0, a.correctionsAll ?? 0);
  const expPending = Math.max(a.expenses ?? 0, a.expensesAll ?? 0);
  const totalApprovals = leavePending + corrPending + expPending;

  const att = data.attendance;
  const attRate = att?.workingDay && att.active > 0 ? Math.round((att.checkedIn / att.active) * 100) : null;
  const maxDept = Math.max(1, ...(data.company?.departments ?? []).map((x) => x.count));

  const renderSection = (id) => {
    switch (id) {
      case 'approvals': {
        if (!data.approvals && !data.onboarding) return null;
        const queues = [
          { label: 'Leave requests', count: leavePending, to: '/leave', icon: CalendarDays },
          { label: 'Attendance corrections', count: corrPending, to: '/attendance', icon: Clock },
          { label: 'Expense claims', count: expPending, to: '/expenses', icon: Receipt },
          ...(data.onboarding ? [{ label: 'Overdue onboarding tasks', count: data.onboarding.overdueItemsCount, to: '/onboarding', icon: ClipboardCheck }] : []),
        ];
        const hasPending = queues.some((q) => q.count > 0);
        return (
          <DashboardPanel
            key={id}
            title="Approvals & pending tasks"
            subtitle="Actionable items requiring manager or HR decision"
            actionTo="/leave"
            actionLabel="Open queues →"
            headerExtra={<Badge tone={totalApprovals > 0 ? 'amber' : 'green'}>{totalApprovals} awaiting</Badge>}
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {queues.map((q) => (
                <Link key={q.label} to={q.to} className="group flex items-center justify-between rounded-xl border border-ink-100 bg-ink-50/50 p-3.5 transition hover:border-brand-200 hover:bg-brand-50/40">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-ink-600 shadow-sm ring-1 ring-ink-100 group-hover:text-brand-600">
                      <q.icon className="h-4 w-4" />
                    </span>
                    <span className="text-xs font-medium text-ink-700">{q.label}</span>
                  </div>
                  <Badge tone={q.count > 0 ? 'amber' : 'gray'}>{q.count}</Badge>
                </Link>
              ))}
            </div>

            {!hasPending ? (
              <p className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-ink-50/60 py-4 text-sm text-ink-500">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> All approval queues are clear.
              </p>
            ) : (
              <div className="mt-4 grid gap-3 lg:grid-cols-3">
                {a.pendingLeaveItems?.length > 0 && (
                  <div className="rounded-xl border border-ink-100 p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Leave requests</p>
                      <Link to="/leave" className="text-xs font-medium text-brand-600 hover:underline">Review</Link>
                    </div>
                    <ul className="divide-y divide-ink-100 text-xs">
                      {a.pendingLeaveItems.map((item) => (
                        <li key={item.id} className="py-2">
                          <Link to="/leave" className="flex items-center justify-between gap-2 hover:text-brand-700">
                            <span className="truncate font-medium text-ink-900">{item.employee}</span>
                            <Badge tone="amber">{item.days}d</Badge>
                          </Link>
                          <p className="mt-0.5 text-ink-400">{item.type} · {fmtDate(item.startDate)}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {a.pendingCorrectionItems?.length > 0 && (
                  <div className="rounded-xl border border-ink-100 p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Attendance fixes</p>
                      <Link to="/attendance" className="text-xs font-medium text-brand-600 hover:underline">Review</Link>
                    </div>
                    <ul className="divide-y divide-ink-100 text-xs">
                      {a.pendingCorrectionItems.map((item) => (
                        <li key={item.id} className="py-2">
                          <Link to="/attendance" className="flex items-center justify-between gap-2 hover:text-brand-700">
                            <span className="truncate font-medium text-ink-900">{item.employee}</span>
                            <span className="shrink-0 text-ink-400">{fmtDate(item.date)}</span>
                          </Link>
                          <p className="mt-0.5 truncate text-ink-400">{item.reason}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {a.pendingExpenseItems?.length > 0 && (
                  <div className="rounded-xl border border-ink-100 p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Expense claims</p>
                      <Link to="/expenses" className="text-xs font-medium text-brand-600 hover:underline">Review</Link>
                    </div>
                    <ul className="divide-y divide-ink-100 text-xs">
                      {a.pendingExpenseItems.map((item) => (
                        <li key={item.id} className="py-2">
                          <Link to="/expenses" className="flex items-center justify-between gap-2 hover:text-brand-700">
                            <span className="truncate font-medium text-ink-900">{item.employee}</span>
                            <span className="font-semibold tabular-nums text-ink-800">{rupees(item.totalMinor)}</span>
                          </Link>
                          <p className="mt-0.5 truncate text-ink-400">{item.claimNo} · {item.title}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </DashboardPanel>
        );
      }

      case 'attendance': {
        if (!att) return null;
        return (
          <DashboardPanel
            key={id}
            title="Attendance monitoring"
            subtitle={att.workingDay ? 'Live workforce check-in status for today' : 'Non-working day or company holiday'}
            actionTo="/attendance"
            actionLabel="Daily view →"
            headerExtra={attRate !== null && <Badge tone={attRate >= 80 ? 'green' : 'amber'}>{attRate}% checked in</Badge>}
          >
            {!att.workingDay ? (
              <EmptyState icon={Clock} title="Non-working day today" description="No scheduled shift check-ins are expected today according to company work week and holiday settings." />
            ) : (
              <div className="space-y-4">
                <div className="flex h-3 overflow-hidden rounded-full bg-ink-100">
                  {att.active > 0 && (
                    <>
                      <div className="bg-emerald-500" style={{ width: `${(att.checkedIn / att.active) * 100}%` }} title={`Checked in: ${att.checkedIn}`} />
                      <div className="bg-sky-500" style={{ width: `${(att.onLeave / att.active) * 100}%` }} title={`On leave: ${att.onLeave}`} />
                      <div className="bg-amber-400" style={{ width: `${(att.notCheckedIn / att.active) * 100}%` }} title={`Not in yet: ${att.notCheckedIn}`} />
                    </>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {[
                    ['Checked in', att.checkedIn, 'green'],
                    ['Checked out', att.checkedOut, 'indigo'],
                    ['Late today', att.lateToday ?? 0, (att.lateToday ?? 0) > 0 ? 'amber' : 'gray'],
                    ['On leave', att.onLeave, 'blue'],
                    ['Not in yet', att.notCheckedIn, att.notCheckedIn > 0 ? 'amber' : 'gray'],
                  ].map(([lbl, val, tone]) => (
                    <Link key={lbl} to="/attendance" className="rounded-xl border border-ink-100 bg-ink-50/50 p-3 transition hover:border-brand-200">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-ink-500">{lbl}</span>
                        <Badge tone={tone}>{val}</Badge>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </DashboardPanel>
        );
      }

      case 'departments': {
        if (!data.company) return null;
        const cats = Object.entries(data.company.categories || {});
        return (
          <DashboardPanel
            key={id}
            title="Department statistics & workforce analytics"
            subtitle={`${data.company.headcount} active · ${data.company.inactiveCount ?? 0} inactive`}
            actionTo="/organization"
            actionLabel="Org chart →"
          >
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="space-y-3 lg:col-span-2">
                {data.company.departments.map((d) => {
                  const pct = data.company.headcount ? Math.round((d.count / data.company.headcount) * 100) : 0;
                  return (
                    <div key={d.name}>
                      <div className="mb-1 flex items-center justify-between text-sm">
                        <span className="font-medium text-ink-800">{d.name}</span>
                        <span className="tabular-nums text-xs text-ink-500">
                          <strong className="text-ink-900">{d.count}</strong> ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-ink-100">
                        <div className="h-2 rounded-full bg-brand-600" style={{ width: `${(d.count / maxDept) * 100}%` }} />
                      </div>
                    </div>
                  );
                })}
                {!data.company.departments.length && <p className="text-sm text-ink-400">No departments with active employees yet.</p>}
              </div>

              <div className="rounded-xl border border-ink-100 bg-ink-50/50 p-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-500">Employment mix</p>
                <ul className="space-y-2 text-sm">
                  {cats.map(([k, count]) => (
                    <li key={k} className="flex items-center justify-between">
                      <span className="text-ink-700">{categoryLabel(k)}</span>
                      <Badge tone="indigo">{count}</Badge>
                    </li>
                  ))}
                  {!cats.length && <li className="text-xs text-ink-400">No employee category data yet.</li>}
                </ul>
              </div>
            </div>
          </DashboardPanel>
        );
      }

      case 'recruitment': {
        if (!data.recruitment) return null;
        const r = data.recruitment;
        const maxStage = Math.max(1, ...STAGE_LABEL.map(([k]) => r.stageCounts?.[k] ?? 0));
        return (
          <DashboardPanel
            key={id}
            title="Recruitment overview"
            subtitle={`${r.openingsCount} open requisitions · ${r.totalOpenPositions} seats remaining · ${r.upcomingInterviewsCount} upcoming interviews`}
            actionTo="/recruitment"
            actionLabel="Open ATS →"
          >
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Candidate pipeline</p>
                {STAGE_LABEL.map(([key, label, bar]) => {
                  const cnt = r.stageCounts?.[key] ?? 0;
                  return (
                    <div key={key}>
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="font-medium text-ink-700">{label}</span>
                        <span className="font-semibold tabular-nums text-ink-800">{cnt}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-ink-100">
                        <div className={`h-2 rounded-full ${bar}`} style={{ width: `${cnt ? Math.max(6, (cnt / maxStage) * 100) : 0}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Active job openings</p>
                {r.topOpenings?.length ? (
                  <ul className="divide-y divide-ink-100 rounded-xl border border-ink-100">
                    {r.topOpenings.map((op) => (
                      <li key={op.id} className="flex items-center justify-between px-3 py-2.5 text-sm">
                        <Link to="/recruitment" className="min-w-0 truncate font-medium text-ink-800 hover:text-brand-700">{op.title}</Link>
                        <Badge tone="blue">{op.filledCount} / {op.openings} filled</Badge>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState icon={UserPlus} title="No open positions" description="Create a job opening in Recruitment to start tracking candidates." />
                )}
              </div>
            </div>
          </DashboardPanel>
        );
      }

      case 'lifecycle': {
        if (!data.company && !data.onboarding && data.expiringDocumentsCount === undefined) return null;
        return (
          <DashboardPanel
            key={id}
            title="Employee lifecycle & onboarding"
            subtitle={`New hires in last ${range} days, onboarding progress, and compliance expiries`}
            actionTo="/onboarding"
            actionLabel="Manage plans →"
          >
            <div className="grid gap-5 lg:grid-cols-3">
              <div className="rounded-xl border border-ink-100 p-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Joined last {range}d</p>
                  <Link to="/employees" className="text-xs font-medium text-brand-600 hover:underline">Directory</Link>
                </div>
                {data.company?.recentHires?.length ? (
                  <ul className="divide-y divide-ink-100 text-xs">
                    {data.company.recentHires.map((h) => (
                      <li key={h.id} className="py-2">
                        <Link to={`/employees/${h.id}`} className="font-semibold text-ink-900 hover:text-brand-700">{h.name}</Link>
                        <p className="text-ink-400">{h.designation || h.department || h.employeeCode} · {fmtDate(h.joiningDate)}</p>
                      </li>
                    ))}
                  </ul>
                ) : <p className="py-4 text-xs text-ink-400">No joiners in the last {range} days.</p>}
              </div>

              <div className="rounded-xl border border-ink-100 p-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Active onboarding</p>
                  <Badge tone="indigo">{data.onboarding?.activeCount ?? 0} active</Badge>
                </div>
                {data.onboarding?.plans?.length ? (
                  <ul className="space-y-3 text-xs">
                    {data.onboarding.plans.map((p) => (
                      <li key={p.id}>
                        <div className="mb-1 flex justify-between">
                          <span className="truncate font-medium text-ink-900">{p.employee}</span>
                          <span className="tabular-nums text-ink-500">{p.percent}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-ink-100">
                          <div className="h-1.5 rounded-full bg-brand-600" style={{ width: `${p.percent}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : <p className="py-4 text-xs text-ink-400">No onboarding plans in progress.</p>}
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-ink-100 bg-ink-50/50 p-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Document compliance</p>
                  <div className="mt-3 flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-200/70">
                      <FileWarning className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-xl font-bold tabular-nums text-ink-900">{data.expiringDocumentsCount ?? 0}</p>
                      <p className="text-xs text-ink-500">Documents expiring within 30 days</p>
                    </div>
                  </div>
                </div>
                <Link to="/documents" className="btn btn-outline btn-sm mt-4 w-full">Open document vault</Link>
              </div>
            </div>
          </DashboardPanel>
        );
      }

      case 'payroll':
        return (
          <DashboardPanel
            key={id}
            title="Payroll processing status"
            subtitle="Compensation runs and payslip generation"
            actionTo="/m/payroll"
            actionLabel="Module status →"
            headerExtra={<Badge tone="gray">Coming Soon</Badge>}
          >
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-ink-100 bg-ink-50/60 p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-brand-600 ring-1 ring-ink-100">
                  <Wallet className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-ink-900">Payroll module is planned</p>
                  <p className="text-xs text-ink-500">Approved leave, attendance summaries, and paid expense claims will feed into payroll cycles once enabled.</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {can('expenses.manage') && (
                  <Link to="/expenses" className="btn btn-outline btn-sm">Review reimbursements</Link>
                )}
              </div>
            </div>
          </DashboardPanel>
        );

      case 'events':
        return (
          <div key={id} className="grid gap-5 lg:grid-cols-2">
            <DashboardPanel title="HR notifications & upcoming events" actionTo="/leave" actionLabel="Holidays →">
              <div className="space-y-4">
                {data.notifications?.length > 0 && (
                  <div>
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-500">
                      <Bell className="h-3.5 w-3.5 text-brand-600" /> Unread notifications ({data.unreadNotifications})
                    </p>
                    <ul className="divide-y divide-ink-100 rounded-xl border border-ink-100 text-xs">
                      {data.notifications.map((n) => (
                        <li key={n.id} className="px-3 py-2">
                          <Link to={n.link || '/'} className="block hover:text-brand-700">
                            <p className="font-medium text-ink-900">{n.title}</p>
                            {n.body && <p className="truncate text-ink-400">{n.body}</p>}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-500">Upcoming holidays</p>
                    <ul className="divide-y divide-ink-100 text-xs">
                      {data.upcomingHolidays.map((h) => (
                        <li key={h.date} className="flex items-center justify-between py-2">
                          <span className="font-medium text-ink-800">{h.name}</span>
                          <span className="text-ink-400">{fmtDate(h.date)}</span>
                        </li>
                      ))}
                      {!data.upcomingHolidays.length && <li className="py-2 text-ink-400">None in the next 60 days.</li>}
                    </ul>
                  </div>

                  {data.company && (
                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-500">Work anniversaries</p>
                      <ul className="divide-y divide-ink-100 text-xs">
                        {data.company.anniversaries.map((x) => (
                          <li key={x.employeeCode} className="flex items-center justify-between py-2">
                            <span className="truncate font-medium text-ink-800">{x.name} <Badge tone="indigo">{x.years}y</Badge></span>
                            <span className="shrink-0 text-ink-400">{fmtDate(x.date)}</span>
                          </li>
                        ))}
                        {!data.company.anniversaries.length && <li className="py-2 text-ink-400">None in the next 30 days.</li>}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            </DashboardPanel>

            {data.recentActivity ? (
              <DashboardPanel title="Recent audit activity" subtitle="System-wide compliance trail">
                <ul className="divide-y divide-ink-100 text-xs">
                  {data.recentActivity.map((r, i) => (
                    <li key={i} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="min-w-0 truncate">
                        <span className="font-semibold capitalize text-ink-900">{r.action.replace(/_/g, ' ').toLowerCase()}</span>
                        <span className="text-ink-400"> · {r.entity}</span>
                      </span>
                      <span className="shrink-0 text-ink-400">{r.actor}</span>
                    </li>
                  ))}
                  {!data.recentActivity.length && <li className="py-6 text-center text-ink-400">No recent audit events.</li>}
                </ul>
              </DashboardPanel>
            ) : (
              <DashboardPanel title="Company announcements" actionTo="/announcements">
                <ul className="divide-y divide-ink-100 text-sm">
                  {(data.recentAnnouncements || []).map((a) => (
                    <li key={a.id} className="py-2.5">
                      <Link to="/announcements" className="block hover:text-brand-700">
                        <p className="font-medium text-ink-900">{a.title}</p>
                        <p className="mt-0.5 line-clamp-2 text-xs text-ink-500">{a.body}</p>
                      </Link>
                    </li>
                  ))}
                  {!data.recentAnnouncements?.length && <li className="py-6 text-center text-xs text-ink-400">No recent announcements.</li>}
                </ul>
              </DashboardPanel>
            )}
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
            <Building2 className="h-5 w-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="page-title">HR Command Center</h1>
              <Badge tone="indigo">{data.role}</Badge>
            </div>
            <p className="page-subtitle">
              {fmtDate(data.date)} · {data.timezone} · Workforce &amp; operations overview
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {headerExtra}
          <select
            value={range}
            onChange={(e) => onRangeChange(Number(e.target.value))}
            aria-label="Date range filter"
            className="input !w-auto !py-1.5 text-xs font-medium"
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
          <button type="button" onClick={() => setCustomizing(true)} className="btn btn-outline btn-sm">
            <SlidersHorizontal className="h-3.5 w-3.5" /> Customize
          </button>
          {can('employees.create') && (
            <Link to="/employees/new" className="btn btn-primary btn-sm">
              <Plus className="h-3.5 w-3.5" /> Add employee
            </Link>
          )}
          {!can('employees.create') && can('attendance.read') && (
            <Link to="/attendance" className="btn btn-primary btn-sm">
              <Clock className="h-3.5 w-3.5" /> Daily attendance
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-5">
        {data.company && (
          <KpiCard
            to="/employees"
            icon={Users}
            tone="brand"
            label="Active workforce"
            value={data.company.headcount}
            hint={`+${data.company.joinedInRange} joined in last ${range}d`}
          />
        )}
        {att && (
          <KpiCard
            to="/attendance"
            icon={Clock}
            tone="green"
            label="Attendance today"
            value={att.workingDay ? `${att.checkedIn} / ${att.active}` : 'Off day'}
            hint={att.workingDay ? `${att.onLeave} on leave · ${att.notCheckedIn} pending` : 'Holiday or week off'}
          />
        )}
        {data.approvals && (
          <KpiCard
            to={leavePending > 0 ? '/leave' : corrPending > 0 ? '/attendance' : '/expenses'}
            icon={CalendarDays}
            tone={totalApprovals > 0 ? 'amber' : 'green'}
            label="Pending approvals"
            value={totalApprovals}
            hint={`${leavePending} leave · ${corrPending} fixes · ${expPending} expenses`}
          />
        )}
        {data.recruitment && (
          <KpiCard
            to="/recruitment"
            icon={Briefcase}
            tone="sky"
            label="Open positions"
            value={data.recruitment.totalOpenPositions}
            hint={`${data.recruitment.openingsCount} active roles · ${data.recruitment.upcomingInterviewsCount} interviews`}
          />
        )}
        {data.onboarding ? (
          <KpiCard
            to="/onboarding"
            icon={ClipboardCheck}
            tone="violet"
            label="Active onboarding"
            value={data.onboarding.activeCount}
            hint={`${data.onboarding.pendingItemsCount} open tasks (${data.onboarding.overdueItemsCount} overdue)`}
          />
        ) : (
          <KpiCard
            to="/announcements"
            icon={Megaphone}
            tone="sky"
            label="Unread broadcasts"
            value={data.unreadAnnouncements}
            hint={`${data.unreadNotifications} unread alerts`}
          />
        )}
      </div>

      <div className="space-y-5">
        {sections.filter((s) => s.visible).map((s) => renderSection(s.id))}
      </div>

      {customizing && (
        <CustomizeModal
          sections={sections}
          onSave={save}
          onReset={reset}
          onClose={() => setCustomizing(false)}
        />
      )}
    </div>
  );
}
