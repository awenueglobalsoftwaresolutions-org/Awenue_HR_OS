import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../../lib/auth.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import RolesPanel from './RolesPanel.jsx';
import UsersPanel from './UsersPanel.jsx';

export default function AccessControl() {
  const { can } = useAuth();
  const tabs = [can('users.read') && 'Users', can('roles.manage') && 'Roles & permissions'].filter(Boolean);
  const [tab, setTab] = useState(tabs[0]);

  if (!tabs.length) return <p className="text-slate-500">You do not have access to this module.</p>;
  return (
    <div className="mx-auto max-w-7xl space-y-5 animate-fade-up">
      <PageHeader icon={ShieldCheck} title="Roles & Access Control" subtitle="Manage user accounts, role assignments, and module permissions." />
      <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-ink-200">
        {tabs.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`tab ${tab === t ? 'tab-active' : ''}`}>{t}</button>
        ))}
      </div>
      {tab === 'Users' ? <UsersPanel /> : <RolesPanel />}
    </div>
  );
}
