import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, CheckCircle2, Clock, Megaphone, Plane, Receipt, Users, UserPlus, Wallet, FileText, Briefcase, LogOut } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { fmtDate } from '../../lib/constants.js';

const TONE = {
  brand: 'bg-brand-50 text-brand-600', green: 'bg-green-50 text-green-600', amber: 'bg-amber-50 text-amber-600',
  sky: 'bg-sky-50 text-sky-600', rose: 'bg-rose-50 text-rose-600', violet: 'bg-violet-50 text-violet-600',
};
const clock = (iso, tz) => (iso ? new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: tz }) : '—');
const hours = (m) => (m == null ? '—' : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`);
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const initials = (name = '') => name.split(' ').slice(0, 2).map((p) => p[0]).join('').toUpperCase();

// ---------- building blocks
function Tile({ to, icon: Icon, tone = 'brand', label, value, hint }) {
  const body = (
    <div className="card h-full p-5 transition-all hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md">
      <div className="flex items-start justify-between">
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${TONE[tone]}`}><Icon size={19} /></span>
        {to && <ArrowRight size={15} className="text-slate-300" />}
      </div>
      <p className="mt-4 text-3xl font-semibold tabular-nums tracking-tight text-slate-900">{value}</p>
      <p className="mt-1 text-sm font-medium text-slate-600">{label}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-400">{hint}</p>}
    </div>
  );
  return to ? <Link to={to} className="block rounded-xl focus-visible:outline-none">{body}</Link> : body;
}

function Panel({ title, action, children, className = '' }) {
  return (
    <section className={`card flex flex-col p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
        {action}
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  );
}

const Empty = ({ children }) => <p className="py-6 text-center text-sm text-slate-400">{children}</p>;
const Row = ({ children }) => <li className="flex items-center justify-between gap-3 py-2.5 text-sm">{children}</li>;
const Chip = ({ children, tone = 'bg-slate-100 text-slate-600' }) => <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{children}</span>;

function Avatar({ name }) {
  return <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[11px] font-semibold text-brand-700">{initials(name)}</span>;
}

function QuickActions({ can }) {
  const actions = [
    can('leave.self') && { to: '/leave', icon: CalendarDays, label: 'Apply for leave' },
    can('attendance.self') && { to: '/attendance', icon: Clock, label: 'Attendance & corrections' },
    can('expenses.self') && { to: '/expenses', icon: Receipt, label: 'Claim an expense' },
    can('profile.self') && { to: '/self-service', icon: FileText, label: 'My profile & documents' },
    can('shifts.self') && { to: '/shifts', icon: Briefcase, label: 'My schedule' },
  ].filter(Boolean);
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {actions.map((a) => (
        <li key={a.to}>
          <Link to={a.to} className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:border-brand-200 hover:bg-brand-50/50 hover:text-brand-700">
            <a.icon size={16} className="text-brand-600" /> {a.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

// ---------- employee home
function TodayCard({ d }) {
  const me = d.me;
  const tz = d.timezone;
  let status = { title: 'Not checked in yet', text: me.shift ? `Your shift starts ${me.shift.startTime}` : 'Check in when you start work', tone: 'bg-slate-100 text-slate-600', label: 'Not in' };
  if (me.weekOff) status = { title: 'Week off today', text: 'Enjoy your day off', tone: 'bg-slate-100 text-slate-600', label: 'Off' };
  else if (me.checkedOut) status = { title: `Day complete · ${hours(me.workedMinutes)}`, text: `Checked in ${clock(me.checkInAt, tz)} · out ${clock(me.checkOutAt, tz)}`, tone: 'bg-green-50 text-green-700', label: 'Done' };
  else if (me.checkedIn) status = { title: `Working since ${clock(me.checkInAt, tz)}`, text: me.late ? 'Checked in after your shift start' : 'You are checked in', tone: me.late ? 'bg-amber-50 text-amber-700' : 'bg-green-50 text-green-700', label: me.late ? 'Late' : 'In' };
  return (
    <section className="card relative overflow-hidden p-6 lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Today</p>
          <p className="mt-2 text-xl font-semibold tracking-tight">{status.title}</p>
          <p className="mt-1 text-sm text-slate-500">{status.text}</p>
          {me.shift && <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1 text-xs text-slate-600"><Briefcase size={12} /> {me.shift.name} · {me.shift.startTime}–{me.shift.endTime}</p>}
        </div>
        <div className="flex flex-col items-end gap-3">
          <Chip tone={status.tone}>{status.label}</Chip>
          {!me.weekOff && !me.checkedOut && (
            <Link to="/attendance" className="btn btn-primary">{me.checkedIn ? <><LogOut size={16} /> Check out</> : <><Clock size={16} /> Check in</>}</Link>
          )}
        </div>
      </div>
    </section>
  );
}

function EmployeeView({ d, can }) {
  const me = d.me;
  const nextHoliday = d.upcomingHolidays[0];
  const daysTo = nextHoliday ? Math.round((new Date(nextHoliday.date) - new Date(d.date)) / 864e5) : null;
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-3">
        {me && <TodayCard d={d} />}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-1">
          {me && can('leave.self') && <Tile to="/leave" icon={Wallet} tone="green" label="Leave days left" value={me.leaveBalancesReady ? me.leaveDaysLeft : '—'} hint={me.myPendingLeave ? `${me.myPendingLeave} request${me.myPendingLeave === 1 ? '' : 's'} pending` : 'Nothing pending'} />}
          <Tile to="/announcements" icon={Megaphone} tone="sky" label="Unread announcements" value={d.unreadAnnouncements} hint={d.unreadAnnouncements ? 'Tap to read' : 'You are up to date'} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title={`Who's out today · ${d.whosOut.count}`} action={<Link to="/leave" className="text-xs font-medium text-brand-700 hover:underline">Calendar</Link>} className="lg:col-span-1">
          {d.whosOut.people.length === 0 ? <Empty>Everyone is in today.</Empty> : (
            <ul className="space-y-2.5">
              {d.whosOut.people.map((p) => (
                <li key={p.employeeCode} className="flex items-center gap-3 text-sm"><Avatar name={p.name} /><span className="min-w-0 flex-1 truncate font-medium text-slate-700">{p.name}</span><span className="truncate text-xs text-slate-400">{p.department}</span></li>
              ))}
              {d.whosOut.count > d.whosOut.people.length && <li className="pt-1 text-xs text-slate-400">and {d.whosOut.count - d.whosOut.people.length} more</li>}
            </ul>
          )}
        </Panel>

        <Panel title="Upcoming holidays" className="lg:col-span-1">
          {d.upcomingHolidays.length === 0 ? <Empty>No holidays in the next 60 days.</Empty> : (
            <>
              {nextHoliday && (
                <div className="mb-3 rounded-xl bg-violet-50 p-4">
                  <p className="text-xs font-medium uppercase tracking-wide text-violet-600">Next holiday</p>
                  <p className="mt-1 font-semibold text-slate-800">{nextHoliday.name}</p>
                  <p className="text-xs text-slate-500">{fmtDate(nextHoliday.date)}{daysTo !== null && ` · in ${daysTo} day${daysTo === 1 ? '' : 's'}`}</p>
                </div>
              )}
              <ul className="divide-y divide-slate-100">
                {d.upcomingHolidays.slice(1).map((h) => <Row key={h.date}><span className="flex items-center gap-2"><Plane size={14} className="text-slate-400" />{h.name}</span><span className="text-slate-500">{fmtDate(h.date)}</span></Row>)}
              </ul>
            </>
          )}
        </Panel>

        <Panel title="Quick actions" className="lg:col-span-1">
          <QuickActions can={can} />
        </Panel>
      </div>
    </>
  );
}

// ---------- admin / HR home
function AdminView({ d, can }) {
  const a = d.approvals ?? {};
  const att = d.attendance;
  const company = d.company;
  const leaveDue = Math.max(a.leave ?? 0, a.leaveAll ?? 0);
  const corrDue = Math.max(a.corrections ?? 0, a.correctionsAll ?? 0);
  const claimDue = Math.max(a.expenses ?? 0, a.expensesAll ?? 0);
  const attention = [
    { label: 'Leave requests', count: leaveDue, to: '/leave', icon: CalendarDays, tone: 'amber' },
    { label: 'Attendance corrections', count: corrDue, to: '/attendance', icon: Clock, tone: 'amber' },
    { label: 'Expense claims to approve', count: claimDue, to: '/expenses', icon: Receipt, tone: 'amber' },
    { label: 'Expenses waiting for payment', count: a.expensesToPay ?? 0, to: '/expenses', icon: Wallet, tone: 'sky' },
  ].filter((x) => x.count > 0);
  const maxDept = Math.max(1, ...(company?.departments ?? []).map((x) => x.count));
  const present = att?.workingDay ? Math.round((att.checkedIn / Math.max(1, att.active)) * 100) : 0;

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {company && <Tile to="/employees" icon={Users} tone="brand" label="Active employees" value={company.headcount} hint={`${company.joinedLast30Days} joined in the last 30 days`} />}
        {att?.workingDay && <Tile to="/attendance" icon={CheckCircle2} tone="green" label="Checked in today" value={`${att.checkedIn} of ${att.active}`} hint={`${att.late} late · ${att.notCheckedIn} not in yet`} />}
        {att?.workingDay && <Tile icon={Plane} tone="violet" label="On leave today" value={att.onLeave} hint={`${d.whosOut.count} people out in total`} />}
        {d.approvals && <Tile icon={Megaphone} tone="rose" label="Waiting for a decision" value={leaveDue + corrDue + claimDue} hint="Across leave, attendance and expenses" />}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Needs your attention" className="lg:col-span-2" action={<span className="text-xs text-slate-400">{attention.length ? `${attention.length} queue${attention.length === 1 ? '' : 's'}` : ''}</span>}>
          {attention.length === 0 ? (
            <p className="flex h-full min-h-32 flex-col items-center justify-center gap-2 text-sm text-slate-500"><CheckCircle2 size={22} className="text-green-500" /> Nothing is waiting for you.</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {attention.map((x) => (
                <li key={x.label}>
                  <Link to={x.to} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 transition-colors hover:border-brand-200 hover:bg-brand-50/40">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${TONE[x.tone]}`}><x.icon size={17} /></span>
                    <span className="min-w-0 flex-1 text-sm text-slate-700">{x.label}</span>
                    <span className="text-lg font-semibold tabular-nums">{x.count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Attendance today">
          {!att ? <Empty>Attendance is not part of your access.</Empty> : !att.workingDay ? <Empty>Today is a non-working day.</Empty> : (
            <>
              <div className="mb-4">
                <div className="mb-1.5 flex justify-between text-xs text-slate-500"><span>Checked in</span><span className="tabular-nums">{present}%</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-2 rounded-full bg-green-500 transition-[width] duration-500" style={{ width: `${present}%` }} /></div>
              </div>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                {[['Checked out', att.checkedOut], ['Late', att.late], ['On leave', att.onLeave], ['Not in yet', att.notCheckedIn]].map(([l, v]) => (
                  <div key={l} className="rounded-lg bg-slate-50 px-3 py-2.5"><dt className="text-xs text-slate-500">{l}</dt><dd className="text-lg font-semibold tabular-nums">{v}</dd></div>
                ))}
              </dl>
            </>
          )}
        </Panel>

        {company && (
          <Panel title="Headcount by department" className="lg:col-span-2" action={<Link to="/organization" className="text-xs font-medium text-brand-700 hover:underline">Organization</Link>}>
            <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {company.departments.map((x) => (
                <li key={x.name}>
                  <div className="mb-1 flex justify-between text-sm"><span className="truncate text-slate-700">{x.name}</span><span className="tabular-nums text-slate-500">{x.count}</span></div>
                  <div className="h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${(x.count / maxDept) * 100}%` }} /></div>
                </li>
              ))}
              {!company.departments.length && <Empty>No employees yet.</Empty>}
            </ul>
          </Panel>
        )}

        <Panel title={`Who's out today · ${d.whosOut.count}`}>
          {d.whosOut.people.length === 0 ? <Empty>Everyone is in today.</Empty> : (
            <ul className="space-y-2.5">
              {d.whosOut.people.map((p) => <li key={p.employeeCode} className="flex items-center gap-3 text-sm"><Avatar name={p.name} /><span className="min-w-0 flex-1 truncate font-medium text-slate-700">{p.name}</span><span className="truncate text-xs text-slate-400">{p.department}</span></li>)}
            </ul>
          )}
        </Panel>

        {d.recruitment && (
          <Panel title="Hiring" action={<Link to="/recruitment" className="text-xs font-medium text-brand-700 hover:underline">Open pipeline</Link>}>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-brand-50 p-4"><UserPlus size={18} className="text-brand-600" /><p className="mt-2 text-2xl font-semibold tabular-nums">{d.recruitment.openPositions}</p><p className="text-xs text-slate-600">Open positions</p></div>
              <div className="rounded-xl bg-slate-50 p-4"><Users size={18} className="text-slate-500" /><p className="mt-2 text-2xl font-semibold tabular-nums">{d.recruitment.inPipeline}</p><p className="text-xs text-slate-600">Active candidates</p></div>
            </div>
          </Panel>
        )}

        {(can('roles.manage') || can('settings.manage') || can('audit.read')) && (
          <Panel title="Administration">
            <ul className="grid gap-2">
              {can('roles.manage') && <li><Link to="/access" className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 text-sm hover:border-brand-200 hover:bg-brand-50/40"><span>Roles &amp; access control</span><ArrowRight size={14} className="text-slate-300" /></Link></li>}
              {can('settings.manage') && <li><Link to="/settings" className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 text-sm hover:border-brand-200 hover:bg-brand-50/40"><span>Company settings</span><ArrowRight size={14} className="text-slate-300" /></Link></li>}
              {can('audit.read') && <li className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-500"><span>Audit trail</span><span className="text-xs">In recent activity</span></li>}
            </ul>
          </Panel>
        )}

        {company && (
          <Panel title="New joiners · last 30 days">
            {company.newJoiners.length === 0 ? <Empty>No new joiners in the last 30 days.</Empty> : (
              <ul className="divide-y divide-slate-100">
                {company.newJoiners.map((e) => <Row key={e.name + e.joiningDate}><span className="flex min-w-0 items-center gap-3"><Avatar name={e.name} /><span className="truncate font-medium text-slate-700">{e.name}</span></span><span className="shrink-0 text-xs text-slate-400">{e.department ?? ''} · {fmtDate(e.joiningDate)}</span></Row>)}
              </ul>
            )}
          </Panel>
        )}

        <Panel title="Upcoming holidays">
          {d.upcomingHolidays.length === 0 ? <Empty>No holidays in the next 60 days.</Empty> : (
            <ul className="divide-y divide-slate-100">
              {d.upcomingHolidays.map((h) => <Row key={h.date}><span>{h.name}{h.isOptional && <Chip>optional</Chip>}</span><span className="text-slate-500">{fmtDate(h.date)}</span></Row>)}
            </ul>
          )}
        </Panel>

        {company && (
          <Panel title="Work anniversaries · next 30 days">
            {company.anniversaries.length === 0 ? <Empty>None coming up.</Empty> : (
              <ul className="divide-y divide-slate-100">
                {company.anniversaries.map((x) => <Row key={x.employeeCode}><span>{x.name} <Chip tone="bg-brand-50 text-brand-700">{x.years} yr</Chip></span><span className="text-slate-500">{fmtDate(x.date)}</span></Row>)}
              </ul>
            )}
          </Panel>
        )}

        {d.recentActivity && (
          <Panel title="Recent activity" className="lg:col-span-2" action={can('audit.read') ? <span className="text-xs text-slate-400">Latest 8</span> : null}>
            <ul className="divide-y divide-slate-100">
              {d.recentActivity.map((r, i) => (
                <Row key={i}><span className="min-w-0 truncate"><span className="font-medium capitalize text-slate-700">{r.action.replace(/_/g, ' ').toLowerCase()}</span> <span className="text-slate-400">· {r.entity}</span></span><span className="shrink-0 text-xs text-slate-400">{r.actor}</span></Row>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </>
  );
}

// ---------- page
function Skeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="h-16 w-72 animate-pulse rounded-xl bg-slate-200/70" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-36 animate-pulse rounded-xl bg-slate-200/70" />)}</div>
      <div className="grid gap-4 lg:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-56 animate-pulse rounded-xl bg-slate-200/70" />)}</div>
    </div>
  );
}

export default function Dashboard() {
  const { user, can } = useAuth();
  const [raw, setRaw] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/dashboard').then(setRaw).catch((e) => setError(e.message)); }, []);
  if (error) return <div role="alert" className="card border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>;
  if (!raw) return <Skeleton />;
  // Tolerate any section the server could not produce, so the page still renders.
  const d = { upcomingHolidays: [], whosOut: { count: 0, people: [] }, unreadAnnouncements: 0, ...raw };

  const admin = !!d.company; // company-wide data means a leadership view; approvals alone do not
  const firstName = d.greeting;
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-slate-500">{fmtDate(d.date)}</p>
          <h1 className="page-title mt-1">{greeting()}, {firstName}</h1>
          <p className="page-subtitle">{admin ? 'Here is how the company is doing today.' : 'Here is your day at a glance.'}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-medium ${admin ? 'bg-violet-50 text-violet-700' : 'bg-brand-50 text-brand-700'}`}>{user.role}</span>
      </header>

      {admin ? <AdminView d={d} can={can} /> : <EmployeeView d={d} can={can} />}
    </div>
  );
}
