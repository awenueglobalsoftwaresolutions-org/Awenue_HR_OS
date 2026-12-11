import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, CheckCircle2, Clock, FileText, Megaphone, Plane, Plus, Receipt, Users, UserPlus, Wallet, Briefcase, LogOut } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { fmtDate } from '../../lib/constants.js';
import SharedAvatar from '../../components/ui/Avatar.jsx';

const TONE = {
  brand: 'bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200/60',
  green: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200/60',
  amber: 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200/60',
  sky: 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-200/60',
  rose: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200/60',
};
const BAR = { brand: 'bg-brand-600', green: 'bg-emerald-500', amber: 'bg-amber-400', sky: 'bg-sky-500', rose: 'bg-rose-500' };
const clock = (iso, tz) => (iso ? new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: tz }) : '—');
const hours = (m) => (m == null ? '—' : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`);
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const initials = (name = '') => name.split(' ').slice(0, 2).map((p) => p[0]).join('').toUpperCase();

// ---------- building blocks, matching the reference layout
function Section({ title, subtitle, children }) {
  return (
    <section className="space-y-4">
      <div><h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</h2>{subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}</div>
      {children}
    </section>
  );
}

function Metric({ to, icon: Icon, tone = 'brand', label, value, hint }) {
  const body = (
    <div className="card relative flex h-full flex-col overflow-hidden p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{label}</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight text-slate-900">{value}</p>
        </div>
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONE[tone]}`}><Icon size={18} /></span>
      </div>
      <div className="mt-auto flex items-center justify-between gap-2 pt-4">
        <p className="truncate text-xs text-slate-500">{hint}</p>
        <span className={`h-1 w-8 shrink-0 rounded-full ${BAR[tone]}`} aria-hidden="true" />
      </div>
    </div>
  );
  return to ? <Link to={to} className="block h-full rounded-2xl focus-visible:outline-none">{body}</Link> : body;
}

function Card({ icon: Icon, tone = 'brand', title, subtitle, action, badge, children, className = '' }) {
  return (
    <section className={`card flex flex-col p-5 ${className}`}>
      <div className="mb-4 flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div className="flex min-w-0 items-center gap-3">
          {Icon && <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${TONE[tone]}`}><Icon size={15} /></span>}
          <div className="min-w-0"><h3 className="truncate text-sm font-semibold text-slate-900">{title}</h3>{subtitle && <p className="truncate text-xs text-slate-400">{subtitle}</p>}</div>
        </div>
        {badge ?? action}
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  );
}

function Empty({ icon: Icon = FileText, text }) {
  return (
    <div className="flex h-full min-h-[8rem] flex-col items-center justify-center gap-2 py-4 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400"><Icon size={20} /></span>
      <p className="text-xs text-slate-400">{text}</p>
    </div>
  );
}

function Bars({ rows, max, tone = 'brand' }) {
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.name}>
          <div className="mb-1.5 flex justify-between text-xs"><span className="truncate text-slate-700">{r.name}</span><span className="tabular-nums text-slate-500">{r.count}</span></div>
          <div className="h-2 rounded-full bg-slate-100"><div className={`h-2 rounded-full ${BAR[tone]}`} style={{ width: `${max ? (r.count / max) * 100 : 0}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

const List = ({ children }) => <ul className="divide-y divide-slate-100">{children}</ul>;
const Row = ({ children }) => <li className="flex items-center justify-between gap-3 py-2.5 text-sm">{children}</li>;
const Chip = ({ children, tone = 'bg-slate-100 text-slate-600' }) => <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${tone}`}>{children}</span>;
const Avatar = ({ name, employeeId }) => <SharedAvatar name={name} seed={name} employeeId={employeeId} size="sm" />;

// ---------- hero banner with role actions
function Hero({ d, admin, can, firstName }) {
  const actions = admin
    ? [
        can('employees.create') && { to: '/employees/new', label: 'Add employee', icon: UserPlus, primary: true },
        can('recruitment.manage') && { to: '/recruitment', label: 'New opening', icon: Briefcase },
        can('expenses.manage') && { to: '/expenses', label: 'Review claims', icon: Receipt },
      ].filter(Boolean)
    : [
        d.me && { to: '/attendance', label: d.me.checkedOut ? 'Day complete' : d.me.checkedIn ? 'Check out' : 'Check in', icon: d.me.checkedIn && !d.me.checkedOut ? LogOut : Clock, primary: true },
        can('leave.self') && { to: '/time?tab=leave', label: 'Apply for leave', icon: CalendarDays },
        can('expenses.self') && { to: '/expenses', label: 'Claim expense', icon: Receipt },
      ].filter(Boolean);
  return (
    <section className="relative overflow-hidden rounded-2xl bg-brand-gradient p-6 text-white shadow-md sm:p-7">
      <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/5 blur-2xl" aria-hidden="true" />
      <div className="relative flex flex-wrap items-end justify-between gap-6">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-brand-100 ring-1 ring-inset ring-white/15 backdrop-blur-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> {admin ? 'Admin overview' : 'Personal workspace'}
          </span>
          <h1 className="mt-2.5 text-2xl font-semibold tracking-tight sm:text-3xl">{greeting()}, {firstName}</h1>
          <p className="mt-1.5 max-w-xl text-sm text-brand-100/90">{admin ? 'Live people, attendance and approvals across the company today.' : 'Your day, your leave and what is happening around you.'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {actions.map((a) => (
            <Link key={a.to + a.label} to={a.to} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-all active:scale-[0.98] ${a.primary ? 'bg-white text-brand-700 shadow-sm hover:bg-brand-50' : 'bg-white/10 text-white ring-1 ring-white/20 backdrop-blur-sm hover:bg-white/20'}`}>
              <a.icon size={15} /> {a.label}
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

// ---------- employee view
function EmployeeView({ d, can }) {
  const me = d.me;
  const tz = d.timezone;
  const nextHoliday = d.upcomingHolidays[0];
  const daysTo = nextHoliday ? Math.round((new Date(nextHoliday.date) - new Date(d.date)) / 864e5) : null;
  const status = !me ? null
    : me.weekOff ? { v: 'Week off', h: 'Enjoy the day off', tone: 'brand' }
    : me.checkedOut ? { v: hours(me.workedMinutes), h: `In ${clock(me.checkInAt, tz)} · out ${clock(me.checkOutAt, tz)}`, tone: 'green' }
    : me.checkedIn ? { v: `Since ${clock(me.checkInAt, tz)}`, h: me.late ? 'Checked in after shift start' : 'You are checked in', tone: me.late ? 'amber' : 'green' }
    : { v: 'Not in', h: me.shift ? `Shift starts ${me.shift.startTime}` : 'Check in when you start', tone: 'sky' };
  return (
    <>
      <Section title="Key metrics" subtitle="Your numbers for today">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {status && <Metric to="/attendance" icon={Clock} tone={status.tone} label="Today" value={status.v} hint={status.h} />}
          {me && can('leave.self') && <Metric to="/time?tab=leave" icon={Wallet} tone="green" label="Leave days left" value={me.leaveBalancesReady ? me.leaveDaysLeft : '—'} hint={me.myPendingLeave ? `${me.myPendingLeave} request${me.myPendingLeave === 1 ? '' : 's'} pending` : 'Nothing pending'} />}
          <Metric to="/announcements" icon={Megaphone} tone="sky" label="Unread announcements" value={d.unreadAnnouncements} hint={d.unreadAnnouncements ? 'Open to read' : 'You are up to date'} />
          <Metric icon={Users} tone="brand" label="Out today" value={d.whosOut.count} hint={d.whosOut.count ? 'Colleagues on leave' : 'Everyone is in'} />
        </div>
      </Section>

      <Section title="Analytics & insights" subtitle="Your week and what is coming up">
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
          <Card icon={Clock} tone="brand" title="My day" subtitle={me?.shift ? `${me.shift.name} · ${me.shift.startTime}–${me.shift.endTime}` : 'No shift scheduled'}>
            {me ? (
              <div className="space-y-3 text-sm">
                <div className="flex justify-between"><span className="text-slate-500">Check in</span><span className="tabular-nums">{clock(me.checkInAt, tz)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Check out</span><span className="tabular-nums">{clock(me.checkOutAt, tz)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Worked</span><span className="tabular-nums">{hours(me.workedMinutes)}</span></div>
              </div>
            ) : <Empty icon={Clock} text="No attendance record for you." />}
          </Card>
          <Card icon={Plane} tone="sky" title="Who's out today" subtitle={`${d.whosOut.count} colleague${d.whosOut.count === 1 ? '' : 's'}`}>
            {d.whosOut.people.length === 0 ? <Empty icon={CheckCircle2} text="Everyone is in today." /> : (
              <List>{d.whosOut.people.slice(0, 5).map((p) => <Row key={p.employeeCode}><span className="flex min-w-0 items-center gap-2.5"><Avatar name={p.name} employeeId={p.id} /><span className="truncate text-slate-700">{p.name}</span></span><span className="shrink-0 text-xs text-slate-400">{p.department}</span></Row>)}</List>
            )}
          </Card>
          <Card icon={CalendarDays} tone="amber" title="Next holiday" subtitle={nextHoliday ? fmtDate(nextHoliday.date) : 'None in the next 60 days'}>
            {nextHoliday ? (
              <div className="space-y-2">
                <p className="text-base font-semibold text-slate-900">{nextHoliday.name}</p>
                <p className="text-sm text-slate-500">{daysTo === 0 ? 'Today' : `In ${daysTo} day${daysTo === 1 ? '' : 's'}`}</p>
                <List>{d.upcomingHolidays.slice(1, 3).map((h) => <Row key={h.date}><span>{h.name}</span><span className="text-xs text-slate-400">{fmtDate(h.date)}</span></Row>)}</List>
              </div>
            ) : <Empty icon={CalendarDays} text="No holidays coming up." />}
          </Card>
          <Card icon={Megaphone} tone="brand" title="Announcements" subtitle="Company news and policy notices" action={<Link to="/announcements" className="text-xs font-medium text-brand-700 hover:underline">Open</Link>}>
            <div className="flex h-full min-h-[8rem] flex-col items-center justify-center gap-1 text-center">
              <p className="text-3xl font-semibold tabular-nums text-slate-900">{d.unreadAnnouncements}</p>
              <p className="text-xs text-slate-500">unread {d.unreadAnnouncements === 1 ? 'post' : 'posts'}</p>
            </div>
          </Card>
        </div>
      </Section>
    </>
  );
}

// ---------- admin / HR view
function AdminView({ d, can }) {
  const a = d.approvals ?? {};
  const att = d.attendance;
  const company = d.company;
  const leaveDue = Math.max(a.leave ?? 0, a.leaveAll ?? 0);
  const corrDue = Math.max(a.corrections ?? 0, a.correctionsAll ?? 0);
  const claimDue = Math.max(a.expenses ?? 0, a.expensesAll ?? 0);
  const waiting = leaveDue + corrDue + claimDue;
  const present = att?.workingDay ? Math.round((att.checkedIn / Math.max(1, att.active)) * 100) : 0;
  const maxDept = Math.max(1, ...(company?.departments ?? []).map((x) => x.count));

  return (
    <>
      <Section title="Key metrics" subtitle="Live company numbers">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {company && <Metric to="/employees" icon={Users} tone="brand" label="Active employees" value={company.headcount} hint={`${company.joinedLast30Days} joined in 30 days`} />}
          {att?.workingDay && <Metric to="/time" icon={CheckCircle2} tone="green" label="Checked in today" value={`${att.checkedIn} of ${att.active}`} hint={`${att.late} late · ${att.notCheckedIn} not in yet`} />}
          {att?.workingDay && <Metric to="/time" icon={Plane} tone="sky" label="On leave today" value={att.onLeave} hint={`${d.whosOut.count} people out in total`} />}
          {d.approvals && <Metric to="/time" icon={FileText} tone="amber" label="Waiting for a decision" value={waiting} hint="Leave, attendance and claims" />}
        </div>
      </Section>

      <Section title="Analytics & conversion" subtitle="Where the company stands today">
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
          <Card icon={Users} tone="brand" title="Headcount by department" subtitle="Active people per team" action={company && <Link to="/organization" className="text-xs font-medium text-brand-700 hover:underline">Organization</Link>}>
            {!company?.departments.length ? <Empty icon={Users} text="No employees yet." /> : <Bars rows={company.departments.slice(0, 6)} max={maxDept} />}
          </Card>
          <Card icon={Clock} tone="green" title="Attendance today" subtitle={att?.workingDay ? 'Checked in against headcount' : 'Non-working day'}>
            {!att ? <Empty icon={Clock} text="Attendance is not part of your access." /> : !att.workingDay ? <Empty icon={CalendarDays} text="No attendance on a day off." /> : (
              <div className="space-y-4">
                <div><div className="mb-1.5 flex justify-between text-xs text-slate-500"><span>Checked in</span><span className="tabular-nums">{present}%</span></div><div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-emerald-500 transition-[width] duration-500" style={{ width: `${present}%` }} /></div></div>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  {[['Checked out', att.checkedOut], ['Late', att.late], ['On leave', att.onLeave], ['Not in yet', att.notCheckedIn]].map(([l, v]) => (
                    <div key={l} className="rounded-lg bg-slate-50 px-3 py-2"><dt className="text-slate-500">{l}</dt><dd className="text-base font-semibold tabular-nums text-slate-900">{v}</dd></div>
                  ))}
                </dl>
              </div>
            )}
          </Card>
          <Card icon={FileText} tone="amber" title="Approvals queue" subtitle="What is waiting for a decision" action={<Link to="/time" className="text-xs font-medium text-brand-700 hover:underline">Open</Link>}>
            {waiting === 0 ? <Empty icon={CheckCircle2} text="Nothing is waiting for you." /> : (
              <List>
                {[['Leave requests', leaveDue, '/time'], ['Attendance corrections', corrDue, '/time'], ['Expense claims', claimDue, '/expenses'], ['Claims to pay', a.expensesToPay ?? 0, '/expenses']]
                  .filter(([, n]) => n > 0).map(([l, n, to]) => <Row key={l}><Link to={to} className="hover:text-brand-700">{l}</Link><Chip tone="bg-amber-50 text-amber-800">{n}</Chip></Row>)}
              </List>
            )}
          </Card>
          <Card icon={UserPlus} tone="sky" title="Hiring" subtitle="Open positions and active candidates" action={<Link to="/recruitment" className="text-xs font-medium text-brand-700 hover:underline">Pipeline</Link>}>
            {d.recruitment ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-brand-50 p-3"><p className="text-2xl font-semibold tabular-nums text-brand-800">{d.recruitment.openPositions}</p><p className="text-xs text-slate-600">Open positions</p></div>
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-2xl font-semibold tabular-nums text-slate-900">{d.recruitment.inPipeline}</p><p className="text-xs text-slate-600">Active candidates</p></div>
              </div>
            ) : <Empty icon={UserPlus} text="Recruitment is not part of your access." />}
          </Card>
        </div>
      </Section>

      <Section title="Delivery & people" subtitle="Who joined, who is away, and what is coming">
        <div className={`grid gap-4 ${company ? 'md:grid-cols-2 xl:grid-cols-4' : 'lg:grid-cols-3'}`}>
          <Card icon={UserPlus} tone="green" title="New joiners" subtitle="Last 30 days">
            {!company?.newJoiners.length ? <Empty icon={UserPlus} text="No new joiners in the last 30 days." /> : (
              <List>{company.newJoiners.map((e) => <Row key={e.id ?? e.name + e.joiningDate}><span className="flex min-w-0 items-center gap-2.5"><Avatar name={e.name} employeeId={e.id} /><span className="truncate text-slate-700">{e.name}</span></span><span className="shrink-0 text-xs text-slate-400">{fmtDate(e.joiningDate)}</span></Row>)}</List>
            )}
          </Card>
          <Card icon={CalendarDays} tone="amber" title="Upcoming holidays" subtitle="Next 60 days">
            {!d.upcomingHolidays.length ? <Empty icon={CalendarDays} text="No holidays in the next 60 days." /> : (
              <List>{d.upcomingHolidays.map((h) => <Row key={h.date}><span>{h.name}{h.isOptional && <Chip>optional</Chip>}</span><span className="text-xs text-slate-400">{fmtDate(h.date)}</span></Row>)}</List>
            )}
          </Card>
          <Card icon={Plane} tone="sky" title="Who's out today" subtitle={`${d.whosOut.count} colleague${d.whosOut.count === 1 ? '' : 's'}`}>
            {d.whosOut.people.length === 0 ? <Empty icon={CheckCircle2} text="Everyone is in today." /> : (
              <List>{d.whosOut.people.slice(0, 6).map((p) => <Row key={p.employeeCode}><span className="flex min-w-0 items-center gap-2.5"><Avatar name={p.name} employeeId={p.id} /><span className="truncate text-slate-700">{p.name}</span></span><span className="shrink-0 text-xs text-slate-400">{p.department}</span></Row>)}</List>
            )}
          </Card>
          {company && (
            <Card icon={Users} tone="brand" title="Work anniversaries" subtitle="Next 30 days">
              {!company.anniversaries.length ? <Empty icon={Users} text="None coming up." /> : (
                <List>{company.anniversaries.map((x) => <Row key={x.employeeCode}><span className="flex min-w-0 items-center gap-2.5"><Avatar name={x.name} employeeId={x.id} /><span className="truncate text-slate-700">{x.name}</span> <Chip tone="bg-brand-50 text-brand-700">{x.years} yr</Chip></span><span className="shrink-0 text-xs text-slate-400">{fmtDate(x.date)}</span></Row>)}</List>
              )}
            </Card>
          )}
          {d.recentActivity && (
            <Card icon={FileText} tone="brand" title="Recent activity" subtitle="Latest changes in the system" className="md:col-span-2 xl:col-span-4">
              {d.recentActivity.length === 0 ? <Empty text="No activity yet." /> : (
                <List>{d.recentActivity.map((r, i) => <Row key={i}><span className="min-w-0 truncate"><span className="font-medium capitalize text-slate-800">{r.action.replace(/_/g, ' ').toLowerCase()}</span> <span className="text-slate-400">· {r.entity}</span></span><span className="shrink-0 text-xs text-slate-400">{r.actor}</span></Row>)}</List>
              )}
            </Card>
          )}
        </div>
      </Section>
    </>
  );
}

// ---------- page
function Skeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="h-36 animate-pulse rounded-2xl bg-slate-200/70" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-32 animate-pulse rounded-xl bg-slate-200/70" />)}</div>
      <div className="grid gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-52 animate-pulse rounded-xl bg-slate-200/70" />)}</div>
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
  const d = { upcomingHolidays: [], whosOut: { count: 0, people: [] }, unreadAnnouncements: 0, ...raw };
  const admin = !!d.company;
  const firstName = d.greeting;
  return (
    <div className="w-full space-y-8">
      <Hero d={d} admin={admin} can={can} firstName={firstName} />
      {admin ? <AdminView d={d} can={can} /> : <EmployeeView d={d} can={can} />}
    </div>
  );
}
