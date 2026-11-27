import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, CheckCircle2, Clock, Megaphone, Receipt, Users } from 'lucide-react';
import { api } from '../../lib/api.js';
import { fmtDate } from '../../lib/constants.js';

const TONES = { brand: 'bg-brand-50 text-brand-600', green: 'bg-green-50 text-green-600', amber: 'bg-amber-50 text-amber-600', sky: 'bg-sky-50 text-sky-600' };

function Stat({ to, icon: Icon, tone = 'brand', label, value, hint }) {
  const body = (
    <div className="card h-full p-4 transition-colors hover:border-brand-300">
      <div className="flex items-start justify-between">
        <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${TONES[tone]}`}><Icon size={18} /></span>
        {to && <ArrowRight size={14} className="text-slate-300" />}
      </div>
      <p className="mt-3 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
      <p className="text-sm text-slate-500">{label}</p>
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  );
  return to ? <Link to={to} className="block">{body}</Link> : body;
}

const Panel = ({ title, action, children }) => (
  <section className="card p-5">
    <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold text-slate-700">{title}</h2>{action}</div>
    {children}
  </section>
);
const Empty = ({ children }) => <p className="py-4 text-center text-sm text-slate-400">{children}</p>;
const greetingFor = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

export default function Dashboard() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/dashboard').then(setD).catch((e) => setError(e.message)); }, []);
  if (error) return <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>;
  if (!d) return <p className="loading loading">Loading…</p>;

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
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">{greetingFor()}, {d.greeting}</h1>
          <p className="page-subtitle">{fmtDate(d.date)} · {d.timezone}</p>
        </div>
        {d.me && (
          <Link to="/attendance" className="btn btn-primary">
            <Clock size={16} /> {d.me.checkedOut ? 'Day complete' : d.me.checkedIn ? 'Check out' : 'Check in'}
          </Link>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat to="/announcements" icon={Megaphone} tone="sky" label="Unread announcements" value={d.unreadAnnouncements} />
        {d.me && <Stat to="/leave" icon={CalendarDays} tone="amber" label="My pending leave requests" value={d.me.myPendingLeave} />}
        {d.company && <Stat to="/employees" icon={Users} tone="brand" label="Active headcount" value={d.company.headcount} hint={`${d.company.joinedLast30Days} joined in the last 30 days`} />}
        {att?.workingDay && <Stat icon={Clock} tone="green" label="Checked in today" value={`${att.checkedIn} / ${att.active}`} hint={`${att.onLeave} on leave · ${att.notCheckedIn} not in yet`} />}
      </div>

      {d.approvals && (
        <Panel title="Needs your attention">
          {attention.length === 0 ? (
            <p className="flex items-center justify-center gap-2 py-4 text-sm text-slate-500"><CheckCircle2 size={16} className="text-green-500" /> You are all caught up.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {attention.map((x) => (
                <li key={x.label}>
                  <Link to={x.to} className="flex items-center gap-3 py-3 text-sm hover:text-brand-700">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600"><x.icon size={16} /></span>
                    <span className="flex-1">{x.label} waiting for a decision</span>
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">{x.count}</span>
                    <ArrowRight size={14} className="text-slate-300" />
                  </Link>
                </li>
              ))}
              <li className="pt-3 text-xs text-slate-400">{totalAttention} item{totalAttention === 1 ? '' : 's'} in total</li>
            </ul>
          )}
        </Panel>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {d.company && (
          <Panel title="Headcount by department">
            <ul className="space-y-3 text-sm">
              {d.company.departments.map((x) => (
                <li key={x.name}>
                  <div className="mb-1 flex justify-between"><span className="text-slate-700">{x.name}</span><span className="tabular-nums text-slate-500">{x.count}</span></div>
                  <div className="h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${(x.count / maxDept) * 100}%` }} /></div>
                </li>
              ))}
              {!d.company.departments.length && <Empty>No employees yet.</Empty>}
            </ul>
          </Panel>
        )}

        <Panel title="Upcoming holidays">
          <ul className="divide-y divide-slate-100 text-sm">
            {d.upcomingHolidays.map((h) => (
              <li key={h.date} className="flex items-center justify-between py-2.5"><span>{h.name}{h.isOptional && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">optional</span>}</span><span className="text-slate-500">{fmtDate(h.date)}</span></li>
            ))}
            {!d.upcomingHolidays.length && <Empty>No holidays in the next 60 days.</Empty>}
          </ul>
        </Panel>

        {d.company && (
          <Panel title="Work anniversaries · next 30 days">
            <ul className="divide-y divide-slate-100 text-sm">
              {d.company.anniversaries.map((x) => (
                <li key={x.employeeCode} className="flex items-center justify-between py-2.5"><span>{x.name} <span className="ml-1 rounded bg-brand-50 px-1.5 py-0.5 text-xs text-brand-700">{x.years} yr</span></span><span className="text-slate-500">{fmtDate(x.date)}</span></li>
              ))}
              {!d.company.anniversaries.length && <Empty>None coming up.</Empty>}
            </ul>
          </Panel>
        )}

        {d.recentActivity && (
          <Panel title="Recent activity">
            <ul className="divide-y divide-slate-100 text-sm">
              {d.recentActivity.map((r, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0 truncate"><span className="font-medium capitalize">{r.action.replace(/_/g, ' ').toLowerCase()}</span> <span className="text-slate-400">· {r.entity}</span></span>
                  <span className="shrink-0 text-xs text-slate-400">{r.actor}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </div>
  );
}
