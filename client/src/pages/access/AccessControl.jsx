import { useState } from 'react';
import { useAuth } from '../../lib/auth.jsx';
import RolesPanel from './RolesPanel.jsx';
import UsersPanel from './UsersPanel.jsx';

export default function AccessControl() {
  const { can } = useAuth();
  const tabs = [can('users.read') && 'Users', can('roles.manage') && 'Roles & permissions'].filter(Boolean);
  const [tab, setTab] = useState(tabs[0]);

  if (!tabs.length) return <p className="text-slate-500">You do not have access to this module.</p>;
  return (
    <div className="space-y-6">
      <h1 className="page-title">Roles &amp; Access Control</h1>
      <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
        {tabs.map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`tab ${tab === t ? 'tab-active' : ''}`}>{t}</button>
        ))}
      </div>
      {tab === 'Users' ? <UsersPanel /> : <RolesPanel />}
    </div>
  );
}
