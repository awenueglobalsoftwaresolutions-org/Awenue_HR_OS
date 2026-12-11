import { useState } from 'react';
import { useAuth } from '../../lib/auth.jsx';
import CrudPage from '../../components/CrudPage.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import MyLeave from './MyLeave.jsx';
import RequestsPanel from './RequestsPanel.jsx';
import BalancesPanel from './BalancesPanel.jsx';
import HolidaysPanel from './HolidaysPanel.jsx';

const TYPES_CONFIG = {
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

export default function Leave() {
  const { can } = useAuth();
  const any = ['leave.self', 'leave.read', 'leave.approve', 'leave.manage'].some(can);
  const tabs = [
    can('leave.self') && 'My leave',
    can('leave.approve') && 'Team requests',
    can('leave.manage') && 'All requests',
    can('leave.manage') && 'Balances',
    any && 'Holidays',
    can('leave.manage') && 'Leave types',
  ].filter(Boolean);
  const [tab, setTab] = useState(tabs[0]);

  if (!tabs.length) return <p className="text-slate-500">You do not have access to this module.</p>;
  return (
    <div className="space-y-6">
      <h1 className="page-title">Leave Management</h1>
      <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
        {tabs.map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`tab ${tab === t ? 'tab-active' : ''}`}>{t}</button>
        ))}
      </div>
      {tab === 'My leave' && <MyLeave />}
      {tab === 'Team requests' && <RequestsPanel scope="team" />}
      {tab === 'All requests' && <RequestsPanel scope="all" />}
      {tab === 'Balances' && <BalancesPanel />}
      {tab === 'Holidays' && <HolidaysPanel />}
      {tab === 'Leave types' && <CrudPage {...TYPES_CONFIG} />}
    </div>
  );
}
