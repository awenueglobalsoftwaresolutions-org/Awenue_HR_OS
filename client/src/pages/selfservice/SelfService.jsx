import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, CalendarDays, Clock, FolderOpen, Megaphone, Pencil, ClipboardList, UserCircle } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useToast } from '../../components/ui/Toast.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import { categoryLabel, fmtDate, fullName, inputCls } from '../../lib/constants.js';

const Row = ({ label, value }) => (
  <div className="flex justify-between gap-4 border-b border-slate-100 py-2 text-sm last:border-0">
    <dt className="text-slate-500">{label}</dt><dd className="text-right font-medium">{value || '—'}</dd>
  </div>
);

function EditContact({ profile, onClose, onDone }) {
  const toast = useToast();
  const [v, setV] = useState({ phone: profile.phone ?? '', address: profile.address ?? '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api('/self/profile', { method: 'PATCH', body: { phone: v.phone.trim(), address: v.address.trim() } }); toast.success('Contact details updated'); onDone(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="Update contact details" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <label className="block text-sm"><span className="mb-1 block text-slate-600">Phone</span><input maxLength={30} value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} className={inputCls} /></label>
        <label className="block text-sm"><span className="mb-1 block text-slate-600">Address</span><textarea rows={3} maxLength={300} value={v.address} onChange={(e) => setV({ ...v, address: e.target.value })} className={inputCls} /></label>
        <p className="text-xs text-slate-400">Other details such as job title and reporting line are managed by HR.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button disabled={busy} className="btn btn-primary">{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function SelfService() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [editing, setEditing] = useState(false);
  const load = () => api('/self/profile').then(setData).catch((e) => toast.error(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <p className="loading">Loading…</p>;
  if (!data.linked) return <p className="text-slate-500">Your login is not linked to an employee record yet. Ask HR to connect it.</p>;
  const p = data.profile;
  const links = [
    { to: '/attendance', icon: Clock, label: 'Attendance', hint: 'Check in, corrections, monthly view' },
    { to: '/leave', icon: CalendarDays, label: 'Leave', hint: 'Apply, balances, history' },
    { to: '/shifts', icon: Briefcase, label: 'My schedule', hint: 'Upcoming shifts and week offs' },
    { to: '/onboarding', icon: ClipboardList, label: 'Onboarding', hint: 'Your checklist and tasks' },
    { to: '/announcements', icon: Megaphone, label: 'Announcements', hint: 'Company news' },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-5 animate-fade-up">
      <PageHeader
        icon={UserCircle}
        title={fullName(p)}
        subtitle={`${p.employeeCode} · ${p.designation?.title ?? 'No designation'} · ${p.department?.name ?? 'No department'}`}
      />

      <div className="grid gap-5 md:grid-cols-2">
        <section className="card p-5">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-ink-900">Contact</h2>
            <button onClick={() => setEditing(true)} className="flex items-center gap-1 text-sm font-medium text-brand-600 hover:text-brand-800"><Pencil size={13} /> Edit</button>
          </div>
          <dl>
            <Row label="Work email" value={p.workEmail} />
            <Row label="Phone" value={p.phone} />
            <Row label="Address" value={p.address} />
          </dl>
        </section>

        <section className="card p-5">
          <h2 className="mb-2 text-[15px] font-semibold text-ink-900">Employment</h2>
          <dl>
            <Row label="Category" value={categoryLabel(p.category)} />
            <Row label="Joined" value={fmtDate(p.joiningDate)} />
            <Row label="Team" value={p.team?.name} />
            <Row label="Location" value={p.location?.name} />
            <Row label="Reports to" value={p.manager ? fullName(p.manager) : null} />
          </dl>
        </section>
      </div>

      <section>
        <h2 className="mb-3 text-[15px] font-semibold text-ink-900">Quick links</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {links.map((l) => (
            <Link key={l.to} to={l.to} className="surface-card flex items-start gap-3 p-4 hover:-translate-y-0.5 hover:shadow-card-hover">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100"><l.icon size={17} /></span>
              <div><p className="text-sm font-semibold text-ink-900">{l.label}</p><p className="text-xs text-ink-500">{l.hint}</p></div>
            </Link>
          ))}
          <Link to="/documents" className="surface-card flex items-start gap-3 p-4 hover:-translate-y-0.5 hover:shadow-card-hover">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100"><FolderOpen size={17} /></span>
            <div><p className="text-sm font-semibold text-ink-900">Documents</p><p className="text-xs text-ink-500">Contracts, ID proofs and policies</p></div>
          </Link>
        </div>
      </section>

      {editing && <EditContact profile={p} onClose={() => setEditing(false)} onDone={() => { setEditing(false); load(); }} />}
    </div>
  );
}
