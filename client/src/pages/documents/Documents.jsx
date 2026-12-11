import { useState } from 'react';
import { Building2, Lock, ShieldAlert, UserCircle2, Users } from 'lucide-react';
import { useAuth } from '../../lib/auth.jsx';
import ManagerPicker from '../../components/ManagerPicker.jsx';
import FileManager from './FileManager.jsx';

// Documents is a file manager: folders, files, and the list or grid view. Each place is its own tree.
export default function Documents() {
  const { can } = useAuth();
  const admin = can('documents.manage');
  const classified = can('documents.classified');
  const tabs = admin
    ? [
        { id: 'company', label: 'Company', icon: Building2 },
        { id: 'employee', label: 'Employee', icon: Users },
        ...(classified ? [{ id: 'classified', label: 'Classified', icon: ShieldAlert }] : []),
      ]
    : [
        { id: 'company', label: 'Company', icon: Building2 },
        { id: 'personal', label: 'My documents', icon: UserCircle2 },
      ];
  const [tab, setTab] = useState('company');
  const [person, setPerson] = useState(null);
  const current = tabs.find((t) => t.id === tab) ?? tabs[0];
  const blurb = {
    company: 'Policies and documents for everyone in the company.',
    employee: 'Files kept for individual employees. Choose a person to open their folders.',
    classified: 'Restricted. Visible to Super Admin only.',
    personal: 'Your own files, filed by HR. Only you and HR can see them.',
  }[current.id];

  return (
    <div className="w-full space-y-5">
      <header>
        <h1 className="page-title">Documents</h1>
        <p className="page-subtitle">{blurb}</p>
      </header>
      <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist" aria-label="Document places">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={current.id === t.id} onClick={() => setTab(t.id)} className={`tab flex items-center gap-2 ${current.id === t.id ? 'tab-active' : ''}`}>
            <t.icon size={15} />{t.label}
          </button>
        ))}
      </nav>

      {current.id === 'company' && <FileManager space="COMPANY" canWrite={admin} title="Company files" />}
      {current.id === 'classified' && (
        <>
          <div className="flex items-start gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900">
            <Lock size={16} className="mt-0.5 shrink-0" /> Classified files are hidden from HR and from the people they concern.
          </div>
          <FileManager space="CLASSIFIED" canWrite title="Classified files" />
        </>
      )}
      {current.id === 'employee' && (
        <div className="space-y-4">
          <div className="card flex flex-wrap items-center gap-3 p-4">
            <span className="text-sm font-medium text-slate-700">Person</span>
            <div className="min-w-[16rem] flex-1"><ManagerPicker value={person} onChange={setPerson} /></div>
          </div>
          {person ? <FileManager key={person.id} space="EMPLOYEE" employeeId={person.id} canWrite={admin} title={`${person.firstName} ${person.lastName}`} />
            : <p className="card px-6 py-12 text-center text-sm text-slate-500">Choose a person to see their files.</p>}
        </div>
      )}
      {current.id === 'personal' && <FileManager key="mine" space="EMPLOYEE" employeeId="me" canWrite={false} title="My documents" />}
    </div>
  );
}

// A person's own file manager, shown on their profile. HR can work in it; the person sees it read-only.
export function PersonDocuments({ employeeId, isSelf, canManage }) {
  return <FileManager space="EMPLOYEE" employeeId={employeeId} canWrite={canManage && !isSelf} embedded />;
}
