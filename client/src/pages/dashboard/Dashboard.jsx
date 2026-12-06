import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, CheckCircle2, Clock, Megaphone, Receipt, Users } from 'lucide-react';
import { api } from '../../lib/api.js';
import { fmtDate } from '../../lib/constants.js';
import PageHeader from '../../components/common/PageHeader.jsx';
import Badge from '../../components/common/Badge.jsx';

const TONES = {
  brand: 'bg-brand-50 text-brand-600 ring-1 ring-brand-100',
  green: 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70',
  amber: 'bg-amber-50 text-amber-600 ring-1 ring-amber-200/70',
  sky: 'bg-sky-50 text-sky-600 ring-1 ring-sky-200/70',
};

function Stat({ to, icon: Icon, tone = 'brand', label, value, hint }) {
  const body = (
    <div className={`rounded-2xl border border-ink-100 bg-white p-5 shadow-card ${to ? 'group transition duration-200 hover:-translate-y-0.5 hover:shadow-card-hover' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${TONES[tone]}`}>
          <Icon className="h-5 w-5" />
        </span>
        {to && <ArrowRight className="h-4 w-4 text-ink-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />}
      </div>
      <p className="mt-4 text-sm font-medium text-ink-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums tracking-tight text-ink-900">{value}</p>
      {hint && <p className="mt-1 text-xs font-medium text-ink-500">{hint}</p>}
    </div>
  );
  return to ? <Link to={to} className="block">{body}</Link> : body;
}

const Panel = ({ title, actionTo, actionLabel = 'View all →', children, className = '' }) => (
  <section className={`rounded-2xl border border-ink-100 bg-white p-5 shadow-card ${className}`}>
    <div className="mb-3.5 flex items-center justify-between gap-2">
      <h2 className="text-[15px] font-semibold text-ink-900">{title}</h2>
      {actionTo && <Link to={actionTo} className="text-sm font-medium text-brand-600 hover:text-brand-800">{actionLabel}</Link>}
    </div>
    {children}
  </section>
);
const Empty = ({ children }) => <p className="py-6 text-center text-sm text-ink-400">{children}</p>;
const greetingFor = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

export default function Dashboard() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/dashboard').then(setD).catch((e) => setError(e.message)); }, []);
  if (error) return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>;
  if (!d) return <p className="loading">Loading…</p>;

  const a = d.approvals ?? {};
  const attention = [
    { label: 'Leave requests', count: Math.max(a.leave ?? 0, a.leaveAll ?? 0), to: '/leave', icon: CalendarDays },
    { label: 'Attendance corrections', count: Math.max(a.corrections ?? 0, a.correctionsAll ?? 0), to: '/attendance', icon: Clock },
    { label: 'Expense claims', count: Math.max(a.expenses ?? 0, a.expensesAll ?? 0), to: '/expenses', icon: Receipt },
  ].filter((x) => x.count > 0);
  const totalAttention = attention.reduce((s, x) => s + x.count, 0);
  const maxDept = Math.max(1, ...(d.company?.departments ?? []).map((x) => x.count));
  const att = d.attendance;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5 animate-fade-up">
      <PageHeader
        title={`${greetingFor()}, ${d.greeting}`}
        subtitle={`${fmtDate(d.date)} · ${d.timezone}`}
        actions={
          d.me && (
            <Link to="/attendance" className="btn btn-primary">
              <Clock className="h-4 w-4" />
              {d.me.checkedOut ? 'Day complete' : d.me.checkedIn ? 'Check out' : 'Check in'}
            </Link>
          )
        }
      />

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat to="/announcements" icon={Megaphone} tone="sky" label="Unread announcements" value={d.unreadAnnouncements} />
        {d.me && <Stat to="/leave" icon={CalendarDays} tone="amber" label="My pending leave requests" value={d.me.myPendingLeave} />}
        {d.company && <Stat to="/employees" icon={Users} tone="brand" label="Active headcount" value={d.company.headcount} hint={`${d.company.joinedLast30Days} joined in the last 30 days`} />}
        {att?.workingDay && <Stat to="/attendance" icon={Clock} tone="green" label="Checked in today" value={`${att.checkedIn} / ${att.active}`} hint={`${att.onLeave} on leave · ${att.notCheckedIn} not in yet`} />}
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          {d.approvals && (
            <Panel title="Needs your attention">
              {attention.length === 0 ? (
                <p className="flex items-center justify-center gap-2 py-6 text-sm text-ink-500">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" /> You are all caught up.
                </p>
              ) : (
                <ul className="divide-y divide-ink-100">
                  {attention.map((x) => (
                    <li key={x.label}>
                      <Link to={x.to} className="flex items-center gap-3 py-3 text-sm transition hover:text-brand-700">
                        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20">
                          <x.icon className="h-4 w-4" />
                        </span>
                        <span className="flex-1 font-medium text-ink-800">{x.label} waiting for a decision</span>
                        <Badge tone="amber">{x.count}</Badge>
                        <ArrowRight className="h-4 w-4 text-ink-300" />
                      </Link>
                    </li>
                  ))}
                  <li className="pt-3 text-xs text-ink-400">{totalAttention} item{totalAttention === 1 ? '' : 's'} in total</li>
                </ul>
              )}
            </Panel>
          )}

          {d.company && (
            <Panel title="Headcount by department" actionTo="/organization">
              <ul className="space-y-3.5 text-sm">
                {d.company.departments.map((x) => (
                  <li key={x.name}>
                    <div className="mb-1.5 flex justify-between">
                      <span className="font-medium text-ink-700">{x.name}</span>
                      <span className="font-semibold tabular-nums text-ink-600">{x.count}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-ink-100">
                      <div className="h-2 rounded-full bg-brand-600" style={{ width: `${(x.count / maxDept) * 100}%` }} />
                    </div>
                  </li>
                ))}
                {!d.company.departments.length && <Empty>No employees yet.</Empty>}
              </ul>
            </Panel>
          )}

          {d.recentActivity && (
            <Panel title="Recent activity">
              <ul className="divide-y divide-ink-100 text-sm">
                {d.recentActivity.map((r, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="min-w-0 truncate">
                      <span className="font-medium capitalize text-ink-900">{r.action.replace(/_/g, ' ').toLowerCase()}</span>
                      <span className="text-ink-500"> · {r.entity}</span>
                    </span>
                    <span className="shrink-0 text-xs text-ink-400">{r.actor}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>

        <div className="space-y-5 xl:col-span-1">
          <Panel title="Upcoming holidays" actionTo="/leave">
            <ul className="divide-y divide-ink-100 text-sm">
              {d.upcomingHolidays.map((h) => (
                <li key={h.date} className="flex items-center justify-between gap-2 py-2.5">
                  <span className="flex items-center gap-2 font-medium text-ink-800">
                    {h.name}
                    {h.isOptional && <Badge tone="gray">Optional</Badge>}
                  </span>
                  <span className="shrink-0 text-xs text-ink-500">{fmtDate(h.date)}</span>
                </li>
              ))}
              {!d.upcomingHolidays.length && <Empty>No holidays in the next 60 days.</Empty>}
            </ul>
          </Panel>

          {d.company && (
            <Panel title="Work anniversaries · next 30 days" actionTo="/employees">
              <ul className="divide-y divide-ink-100 text-sm">
                {d.company.anniversaries.map((x) => (
                  <li key={x.employeeCode} className="flex items-center justify-between gap-2 py-2.5">
                    <span className="flex items-center gap-2 font-medium text-ink-800">
                      {x.name}
                      <Badge tone="indigo">{x.years} yr</Badge>
                    </span>
                    <span className="shrink-0 text-xs text-ink-500">{fmtDate(x.date)}</span>
                  </li>
                ))}
                {!d.company.anniversaries.length && <Empty>None coming up.</Empty>}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
