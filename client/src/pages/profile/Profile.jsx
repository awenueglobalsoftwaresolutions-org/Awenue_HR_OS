import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Briefcase, CalendarDays, ClipboardList, Clock, Copy, FolderOpen,
  KeyRound, Mail, MapPin, Megaphone, Pencil, Phone, Receipt, ShieldCheck, UserCircle,
} from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import Avatar from '../../components/ui/Avatar.jsx';
import PhotoEditor from '../../components/PhotoEditor.jsx';
import ChangePasswordModal from '../../components/ChangePasswordModal.jsx';
import FileManager from '../documents/FileManager.jsx';
import { categoryLabel, fmtDate, fullName, inputCls } from '../../lib/constants.js';

function Field({ label, children, mono }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 text-sm">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className={`min-w-0 text-right font-medium text-slate-900 ${mono ? 'tabular-nums' : ''}`}>
        {children ?? <span className="font-normal text-slate-300">Not added</span>}
      </dd>
    </div>
  );
}

function Card({ title, action, children, className = '' }) {
  return (
    <section className={`card p-5 ${className}`}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function CopyButton({ value, label }) {
  const toast = useToast();
  if (!value) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied`);
    } catch {
      toast.error('Could not copy. Select the text and copy it manually.');
    }
  };
  return (
    <button type="button" onClick={copy} className="icon-btn h-7 w-7" aria-label={`Copy ${label.toLowerCase()}`}>
      <Copy size={13} />
    </button>
  );
}

function EditContactModal({ profile, onClose, onDone }) {
  const toast = useToast();
  const [v, setV] = useState({ phone: profile.phone ?? '', address: profile.address ?? '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/self/profile', { method: 'PATCH', body: { phone: v.phone.trim(), address: v.address.trim() } });
      toast.success('Contact details updated');
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Update contact details" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium text-slate-700">Phone</span>
          <input maxLength={30} value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} className={inputCls} placeholder="+91 98765 43210" />
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium text-slate-700">Address</span>
          <textarea rows={3} maxLength={300} value={v.address} onChange={(e) => setV({ ...v, address: e.target.value })} className={inputCls} placeholder="Your current residential address" />
        </label>
        <p className="text-xs text-slate-400">Other details such as job title, department, and reporting line are managed by HR.</p>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button disabled={busy} className="btn btn-primary">{busy ? 'Saving…' : 'Save changes'}</button>
        </div>
      </form>
    </Modal>
  );
}

function AccountOnlyView({ user, onOpenPassword }) {
  return (
    <div className="w-full space-y-5">
      <section className="card overflow-hidden">
        <div className="h-20 bg-brand-gradient" />
        <div className="flex flex-wrap items-end gap-5 px-6 pb-6">
          <div className="-mt-10 rounded-full bg-white p-1 shadow-sm">
            <Avatar name={user.name || user.email} seed={user.id} size="xl" />
          </div>
          <div className="min-w-0 flex-1 pt-2">
            <h1 className="truncate text-2xl font-semibold tracking-tight">{user.name || user.email}</h1>
            <p className="mt-1 text-sm text-slate-500">{user.role}</p>
          </div>
          <button type="button" onClick={onOpenPassword} className="btn btn-secondary">
            <KeyRound size={15} /> Change password
          </button>
        </div>
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        <Card title="Account">
          <dl className="divide-y divide-slate-100">
            <Field label="Sign-in email">{user.email}</Field>
            <Field label="Role">{user.role}</Field>
            <Field label="Permissions" mono>{user.permissions?.length ?? 0}</Field>
          </dl>
        </Card>
        <Card title="Employee record">
          <div className="flex items-start gap-3 py-2 text-sm text-slate-600">
            <UserCircle size={18} className="mt-0.5 shrink-0 text-slate-400" />
            <p>Your login is not linked to an employee record yet. Ask HR to connect it if you need attendance, leave, or self-service details.</p>
          </div>
        </Card>
      </div>
    </div>
  );
}

export default function Profile() {
  const { user, can } = useAuth();
  const toast = useToast();
  const hasSelfProfile = can('profile.self');
  const [data, setData] = useState(hasSelfProfile ? null : { linked: false });
  const [tab, setTab] = useState('Overview');
  const [editing, setEditing] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);

  const load = useCallback(() => {
    if (!hasSelfProfile) return;
    api('/self/profile').then(setData).catch((e) => toast.error(e.message));
  }, [hasSelfProfile]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  if (!data) {
    return (
      <div className="w-full space-y-4" aria-busy="true">
        <div className="h-44 animate-pulse rounded-2xl bg-slate-200/60" />
        <div className="h-64 animate-pulse rounded-2xl bg-slate-200/60" />
      </div>
    );
  }

  if (!data.linked) {
    return (
      <>
        <AccountOnlyView user={user} onOpenPassword={() => setPwOpen(true)} />
        {pwOpen && <ChangePasswordModal onClose={() => setPwOpen(false)} />}
      </>
    );
  }

  const p = data.profile;
  const c = p.completeness;
  const canDocs = can('documents.read');
  const tabs = ['Overview', ...(canDocs ? ['Documents'] : []), 'Quick links'];
  const activeTab = tabs.includes(tab) ? tab : 'Overview';

  const links = [
    can('attendance.self') && { to: '/time', icon: Clock, label: 'Attendance', hint: 'Check in, corrections, monthly view' },
    can('leave.self') && { to: '/time?tab=leave', icon: CalendarDays, label: 'Leave', hint: 'Apply, balances, history' },
    can('shifts.self') && { to: '/shifts', icon: Briefcase, label: 'My schedule', hint: 'Upcoming shifts and week offs' },
    can('onboarding.self') && { to: '/onboarding', icon: ClipboardList, label: 'Onboarding', hint: 'Your checklist and tasks' },
    can('expenses.self') && { to: '/expenses', icon: Receipt, label: 'Expenses', hint: 'Submit and track claims' },
    can('announcements.read') && { to: '/announcements', icon: Megaphone, label: 'Announcements', hint: 'Company news and updates' },
    canDocs && { to: '/documents', icon: FolderOpen, label: 'Documents', hint: 'Contracts, ID proofs and policies' },
  ].filter(Boolean);

  return (
    <div className="w-full space-y-5">
      <section className="card overflow-hidden">
        <div className="h-20 bg-brand-gradient" />
        <div className="flex flex-wrap items-end gap-5 px-6 pb-6">
          <div className="-mt-10 rounded-full bg-white p-1 shadow-sm">
            <PhotoEditor employeeId={p.id} name={fullName(p)} size="xl" canEdit />
          </div>
          <div className="min-w-0 flex-1 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-2xl font-semibold tracking-tight text-slate-900">{fullName(p)}</h1>
              <StatusBadge active={p.isActive} />
              <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700">{user.role}</span>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              {p.designation?.title ?? 'No job title'}
              {p.department && <span className="text-slate-400"> · {p.department.name}</span>}
            </p>
            <p className="mt-0.5 text-xs text-slate-400">{p.employeeCode} · joined {fmtDate(p.joiningDate)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setEditing(true)} className="btn btn-secondary">
              <Pencil size={15} /> Edit contact
            </button>
            <button type="button" onClick={() => setPwOpen(true)} className="btn btn-secondary">
              <KeyRound size={15} /> Change password
            </button>
          </div>
        </div>
        <div className="grid gap-px border-t border-slate-100 bg-slate-100 text-sm sm:grid-cols-3">
          {[
            [Mail, p.workEmail, 'Work email'],
            [Phone, p.phone, 'Phone'],
            [MapPin, p.location ? `${p.location.name}${p.location.city ? `, ${p.location.city}` : ''}` : null, 'Location'],
          ].map(([Icon, value, label]) => (
            <div key={label} className="flex items-center gap-3 bg-white px-6 py-3">
              <Icon size={16} className="shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] uppercase tracking-wide text-slate-400">{label}</p>
                <p className="truncate text-slate-800">{value ?? <span className="text-slate-300">Not added</span>}</p>
              </div>
              <CopyButton value={value} label={label} />
            </div>
          ))}
        </div>
      </section>

      {c && c.percent < 100 && (
        <section className="card flex flex-wrap items-center gap-5 p-5">
          <div className="min-w-[10rem] flex-1">
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="font-medium text-slate-700">Profile completeness</span>
              <span className="tabular-nums text-slate-500">{c.percent}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-2 rounded-full bg-brand-600 transition-[width] duration-500" style={{ width: `${c.percent}%` }} />
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {c.missing.map((m) => (
              <span key={m} className="rounded-full bg-amber-50 px-2.5 py-1 text-xs text-amber-800">Add {m.toLowerCase()}</span>
            ))}
          </div>
        </section>
      )}

      <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist" aria-label="Profile sections">
        {tabs.map((t) => (
          <button key={t} role="tab" aria-selected={activeTab === t} onClick={() => setTab(t)} className={`tab ${activeTab === t ? 'tab-active' : ''}`}>
            {t}
          </button>
        ))}
      </nav>

      {activeTab === 'Overview' && (
        <div className="grid gap-5 md:grid-cols-2">
          <Card
            title="Contact"
            action={<button type="button" onClick={() => setEditing(true)} className="flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"><Pencil size={12} /> Edit</button>}
          >
            <dl className="divide-y divide-slate-100">
              <Field label="Work email"><span className="inline-flex items-center gap-1">{p.workEmail}<CopyButton value={p.workEmail} label="Email" /></span></Field>
              <Field label="Phone" mono>{p.phone}</Field>
              <Field label="Address">{p.address}</Field>
            </dl>
          </Card>

          <Card title="Employment">
            <dl className="divide-y divide-slate-100">
              <Field label="Employee ID" mono>{p.employeeCode}</Field>
              <Field label="Category">{categoryLabel(p.category)}</Field>
              <Field label="Joined">{fmtDate(p.joiningDate)}</Field>
              <Field label="Department">{p.department?.name}</Field>
              <Field label="Job title">{p.designation?.title}</Field>
              <Field label="Team">{p.team?.name}</Field>
              <Field label="Location">{p.location ? `${p.location.name}${p.location.city ? `, ${p.location.city}` : ''}` : null}</Field>
              <Field label="Reports to">{p.manager ? fullName(p.manager) : null}</Field>
            </dl>
          </Card>

          <Card
            title="Account & security"
            action={<button type="button" onClick={() => setPwOpen(true)} className="flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"><KeyRound size={12} /> Password</button>}
          >
            <dl className="divide-y divide-slate-100">
              <Field label="Sign-in email">{user.email}</Field>
              <Field label="Role">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700">
                  <ShieldCheck size={12} /> {user.role}
                </span>
              </Field>
              <Field label="Permissions" mono>{user.permissions?.length ?? 0}</Field>
            </dl>
          </Card>

          <Card title={`Direct reports · ${p.reports?.length ?? 0}`}>
            {p.reports?.length ? (
              <ul className="divide-y divide-slate-100">
                {p.reports.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 py-2.5 text-sm">
                    <Avatar name={fullName(r)} seed={r.id} employeeId={r.id} size="sm" />
                    <div className="min-w-0 flex-1">
                      {can('employees.read') ? (
                        <Link to={`/employees/${r.id}`} className="block truncate font-medium text-slate-900 hover:text-brand-700">{fullName(r)}</Link>
                      ) : (
                        <p className="truncate font-medium text-slate-900">{fullName(r)}</p>
                      )}
                      <p className="truncate text-xs text-slate-500">{r.designation?.title ?? r.employeeCode}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-4 text-sm text-slate-400">No direct reports.</p>
            )}
          </Card>
        </div>
      )}

      {activeTab === 'Documents' && canDocs && (
        <FileManager space="EMPLOYEE" employeeId="me" canWrite={false} title="My documents" embedded />
      )}

      {activeTab === 'Quick links' && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {links.map((l) => (
            <Link key={l.to} to={l.to} className="card flex items-start gap-3 p-4 transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                <l.icon size={18} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900">{l.label}</p>
                <p className="text-xs text-slate-500">{l.hint}</p>
              </div>
            </Link>
          ))}
        </div>
      )}

      {editing && <EditContactModal profile={p} onClose={() => setEditing(false)} onDone={() => { setEditing(false); load(); }} />}
      {pwOpen && <ChangePasswordModal onClose={() => setPwOpen(false)} />}
    </div>
  );
}
