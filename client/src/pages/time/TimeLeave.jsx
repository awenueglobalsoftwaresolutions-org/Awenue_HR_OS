import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarDays, Clock, Inbox, ShieldCheck, Users } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import CrudPage from '../../components/CrudPage.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import MyAttendance from '../attendance/MyAttendance.jsx';
import DailyPanel from '../attendance/DailyPanel.jsx';
import ReportPanel from '../attendance/ReportPanel.jsx';
import TeamCorrections from '../attendance/TeamCorrections.jsx';
import MyLeave from '../leave/MyLeave.jsx';
import RequestsPanel from '../leave/RequestsPanel.jsx';
import BalancesPanel from '../leave/BalancesPanel.jsx';
import HolidaysPanel from '../leave/HolidaysPanel.jsx';
import ApprovalsInbox from './ApprovalsInbox.jsx';
import TeamCalendar from './TeamCalendar.jsx';

const LEAVE_TYPES = {
  title: 'Leave types', noun: 'Leave type', endpoint: '/leave/types', permission: 'leave.manage', allowDelete: false,
  columns: [
    { label: 'Name', render: (r) => r.name },
    { label: 'Code', render: (r) => r.code },
    { label: 'Days per year', render: (r) => r.defaultDays },
    { label: 'Paid', render: (r) => (r.isPaid ? 'Paid' : 'Unpaid') },
    { label: 'Status', render: (r) => <StatusBadge active={r.isActive} /> },
  ],
  fields: [
    { name: 'name', label: 'Name', required: true },
    { name: 'code', label: 'Code (e.g. AL)', required: true },
    { name: 'defaultDays', label: 'Default days per year', type: 'number', step: 0.5, required: true },
    { name: 'isPaid', label: 'Paid leave (limited by balance; unpaid leave is unlimited)', type: 'checkbox', default: true },
    { name: 'isActive', label: 'Active', type: 'checkbox', default: true },
  ],
};

const HR_SECTIONS = [
  ['requests', 'All leave'], ['corrections', 'All corrections'], ['daily', 'Daily attendance'], ['report', 'Monthly report'],
  ['balances', 'Balances'], ['holidays', 'Holidays'], ['types', 'Leave types'],
];

export default function TimeLeave() {
  const { user, can } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [pending, setPending] = useState(null);
  const [hrSection, setHrSection] = useState('requests');

  const approver = can('leave.approve') || can('leave.manage') || can('attendance.approve') || can('attendance.manage');
  const hr = can('leave.manage') || can('attendance.manage');
  const tabs = [
    (can('attendance.self') || can('attendance.read')) && { id: 'time', label: 'My time', icon: Clock },
    can('leave.self') && { id: 'leave', label: 'My leave', icon: CalendarDays },
    approver && { id: 'inbox', label: 'Approvals', icon: Inbox, badge: pending },
    approver && { id: 'team', label: 'Team calendar', icon: Users },
    hr && { id: 'hr', label: 'HR', icon: ShieldCheck },
  ].filter(Boolean);

  const requested = params.get('tab');
  const defaultTab = !user?.employeeId && approver ? 'inbox' : tabs[0]?.id;
  const active = tabs.find((t) => t.id === requested)?.id ?? defaultTab;
  const go = (id) => setParams(id === defaultTab ? {} : { tab: id }, { replace: true });

  // Keep the Approvals badge in step with the inbox even when another tab is open
  useEffect(() => {
    if (!approver) return undefined;
    const load = () => {
      const leave = can('leave.approve') || can('leave.manage')
        ? api(`/leave/requests?scope=${can('leave.manage') ? 'all' : 'team'}&status=PENDING&limit=1`).then((d) => d.total) : Promise.resolve(0);
      const corr = can('attendance.approve') || can('attendance.manage')
        ? api(`/attendance/corrections?scope=${can('attendance.manage') ? 'all' : 'team'}&status=PENDING&limit=1`).then((d) => d.total) : Promise.resolve(0);
      Promise.all([leave, corr]).then(([a, b]) => setPending(a + b)).catch(() => setPending(null));
    };
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 60000);
    return () => clearInterval(t);
  }, [approver]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!tabs.length) return <p className="text-slate-500">You do not have access to Time &amp; Leave.</p>;

  return (
    <div className="w-full space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Time &amp; Leave</h1>
          <p className="page-subtitle">Your hours, days off and requests, and what needs your decision.</p>
        </div>
      </header>

      <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist" aria-label="Time and leave sections">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={active === t.id} onClick={() => go(t.id)} className={`tab flex items-center gap-2 ${active === t.id ? 'tab-active' : ''}`}>
            <t.icon size={15} />{t.label}
            {t.badge > 0 && <span className="rounded-full bg-amber-500 px-1.5 text-[11px] font-semibold leading-5 text-white">{t.badge}</span>}
          </button>
        ))}
      </nav>

      {active === 'time' && <MyAttendance />}
      {active === 'leave' && <MyLeave />}
      {active === 'inbox' && <ApprovalsInbox onCount={setPending} />}
      {active === 'team' && <TeamCalendar />}
      {active === 'hr' && (
        <div className="space-y-5">
          <div className="flex gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1" role="tablist" aria-label="HR sections">
            {HR_SECTIONS.map(([k, l]) => (
              <button key={k} role="tab" aria-selected={hrSection === k} onClick={() => setHrSection(k)}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${hrSection === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{l}</button>
            ))}
          </div>
          {hrSection === 'requests' && <RequestsPanel scope="all" />}
          {hrSection === 'corrections' && <TeamCorrections scope="all" />}
          {hrSection === 'daily' && <DailyPanel />}
          {hrSection === 'report' && <ReportPanel />}
          {hrSection === 'balances' && <BalancesPanel />}
          {hrSection === 'holidays' && <HolidaysPanel />}
          {hrSection === 'types' && <CrudPage key="types" {...LEAVE_TYPES} />}
        </div>
      )}
    </div>
  );
}
