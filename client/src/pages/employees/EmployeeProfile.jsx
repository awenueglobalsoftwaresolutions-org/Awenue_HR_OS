import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Copy, FileText, KeyRound, Mail, MapPin, Pencil, Phone, Power, Sun } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { ConfirmDialog, Modal } from '../../components/ui/Modal.jsx';
import Avatar from '../../components/ui/Avatar.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import { categoryLabel, fmtDate, fullName, inputCls } from '../../lib/constants.js';

const TABS = ['Overview', 'Job', 'Personal', 'Access', 'Documents'];

function Field({ label, children, mono }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 text-sm">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className={`min-w-0 text-right font-medium text-slate-900 ${mono ? 'tabular-nums' : ''}`}>{children ?? <span className="font-normal text-slate-300">Not added</span>}</dd>
    </div>
  );
}

function Card({ title, action, children, className = '' }) {
  return (
    <section className={`card p-5 ${className}`}>
      <div className="mb-2 flex items-center justify-between gap-3"><h2 className="text-sm font-semibold text-slate-800">{title}</h2>{action}</div>
      {children}
    </section>
  );
}

function CopyButton({ value, label }) {
  const toast = useToast();
  if (!value) return null;
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); toast.success(`${label} copied`); } catch { toast.error('Could not copy. Select the text and copy it manually.'); }
  };
  return <button onClick={copy} className="icon-btn h-7 w-7" aria-label={`Copy ${label.toLowerCase()}`}><Copy size={13} /></button>;
}

function AccountModal({ employee, onClose, onDone }) {
  const toast = useToast();
  const [roles, setRoles] = useState([]);
  const [v, setV] = useState({ roleId: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/employees/lookup/roles').then(setRoles).catch((e) => setError(e.message)); }, []);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api(`/employees/${employee.id}/account`, { method: 'POST', body: v }); toast.success('Login created'); onDone(); }
    catch (err) { setError(err.details?.map((d) => d.message).join('; ') || err.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="Create login" onClose={onClose} size="sm">
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <p className="text-sm text-slate-500">They will sign in with <span className="font-medium text-slate-700">{employee.workEmail}</span>.</p>
        <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Role</span>
          <select required value={v.roleId} onChange={(e) => setV({ ...v, roleId: e.target.value })} className={inputCls}>
            <option value="">Choose a role…</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select></label>
        <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Temporary password</span>
          <input required minLength={10} type="password" autoComplete="new-password" value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} className={inputCls} placeholder="At least 10 characters" /></label>
        <div className="flex justify-end gap-2 pt-1"><button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button><button disabled={busy} className="btn btn-primary">{busy ? 'Creating…' : 'Create login'}</button></div>
      </form>
    </Modal>
  );
}

export default function EmployeeProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { can, user } = useAuth();
  const [emp, setEmp] = useState(null);
  const [tab, setTab] = useState('Overview');
  const [docs, setDocs] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [account, setAccount] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api(`/employees/${id}`).then(setEmp).catch((e) => { toast.error(e.message); navigate('/employees'); }), [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setEmp(null); load(); setTab('Overview'); }, [load]);
  useEffect(() => {
    if (tab !== 'Documents' || !can('documents.manage') || docs) return;
    api(`/documents?scope=all&employeeId=${id}&limit=50`).then((d) => setDocs(d.items)).catch(() => setDocs([]));
  }, [tab, id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!emp) return <div className="mx-auto max-w-5xl space-y-4" aria-busy="true"><div className="h-36 animate-pulse rounded-xl bg-slate-200/60" /><div className="h-72 animate-pulse rounded-xl bg-slate-200/60" /></div>;

  const isSelf = emp.userId === user.id;
  const hasPersonal = 'dateOfBirth' in emp;
  const toggle = async () => {
    setBusy(true);
    try { await api(`/employees/${id}/${emp.isActive ? 'deactivate' : 'activate'}`, { method: 'POST' }); toast.success(emp.isActive ? 'Employee deactivated' : 'Employee activated'); setConfirm(false); load(); }
    catch (e) { toast.error(e.message); setConfirm(false); } finally { setBusy(false); }
  };
  const c = emp.completeness;
  const tabs = TABS.filter((t) => (t === 'Personal' ? hasPersonal : t === 'Access' ? can('users.read') || can('users.manage') || isSelf : t === 'Documents' ? can('documents.manage') : true));

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Link to="/employees" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={15} /> People</Link>

      <section className="card overflow-hidden">
        <div className="h-20 bg-gradient-to-r from-brand-600 via-brand-500 to-violet-500" />
        <div className="flex flex-wrap items-end gap-5 px-6 pb-6">
          <div className="-mt-10 rounded-full bg-white p-1 shadow-sm"><Avatar name={fullName(emp)} seed={emp.id} size="xl" /></div>
          <div className="min-w-0 flex-1 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-2xl font-semibold tracking-tight">{fullName(emp)}</h1>
              <StatusBadge active={emp.isActive} />
              {emp.onLeaveToday && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700"><Sun size={11} /> On leave today</span>}
            </div>
            <p className="mt-1 text-sm text-slate-600">{emp.designation?.title ?? 'No job title'}{emp.department && <span className="text-slate-400"> · {emp.department.name}</span>}</p>
            <p className="mt-0.5 text-xs text-slate-400">{emp.employeeCode} · joined {fmtDate(emp.joiningDate)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {can('employees.update') && <Link to={`/employees/${id}/edit`} className="btn btn-secondary"><Pencil size={15} /> Edit</Link>}
            {can('users.manage') && !emp.user && <button onClick={() => setAccount(true)} className="btn btn-secondary"><KeyRound size={15} /> Create login</button>}
            {can('employees.deactivate') && <button onClick={() => setConfirm(true)} className="btn btn-secondary"><Power size={15} /> {emp.isActive ? 'Deactivate' : 'Activate'}</button>}
          </div>
        </div>
        <div className="grid gap-px border-t border-slate-100 bg-slate-100 text-sm sm:grid-cols-3">
          {[[Mail, emp.workEmail, 'Work email'], [Phone, emp.phone, 'Phone'], [MapPin, emp.location ? `${emp.location.name}${emp.location.city ? `, ${emp.location.city}` : ''}` : null, 'Location']].map(([Icon, value, label]) => (
            <div key={label} className="flex items-center gap-3 bg-white px-6 py-3">
              <Icon size={16} className="shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1"><p className="text-[11px] uppercase tracking-wide text-slate-400">{label}</p><p className="truncate text-slate-800">{value ?? <span className="text-slate-300">Not added</span>}</p></div>
              <CopyButton value={value} label={label} />
            </div>
          ))}
        </div>
      </section>

      {c && c.percent < 100 && (
        <section className="card flex flex-wrap items-center gap-5 p-5">
          <div className="min-w-[10rem] flex-1">
            <div className="mb-2 flex items-center justify-between text-sm"><span className="font-medium text-slate-700">Profile completeness</span><span className="tabular-nums text-slate-500">{c.percent}%</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-2 rounded-full bg-brand-600 transition-[width] duration-500" style={{ width: `${c.percent}%` }} /></div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {c.missing.map((m) => <span key={m} className="rounded-full bg-amber-50 px-2.5 py-1 text-xs text-amber-800">Add {m.toLowerCase()}</span>)}
          </div>
        </section>
      )}

      <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist" aria-label="Profile sections">
        {tabs.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`tab ${tab === t ? 'tab-active' : ''}`}>{t}</button>
        ))}
      </nav>

      {tab === 'Overview' && (
        <div className="grid gap-5 md:grid-cols-2">
          <Card title="Contact">
            <dl className="divide-y divide-slate-100">
              <Field label="Work email"><span className="inline-flex items-center gap-1">{emp.workEmail}<CopyButton value={emp.workEmail} label="Email" /></span></Field>
              <Field label="Phone">{emp.phone}</Field>
              {hasPersonal && <Field label="Address">{emp.address}</Field>}
            </dl>
          </Card>
          <Card title={`Direct reports · ${emp.reports?.length ?? 0}`}>
            {emp.reports?.length ? (
              <ul className="divide-y divide-slate-100">
                {emp.reports.map((r) => (
                  <li key={r.id}><Link to={`/employees/${r.id}`} className="flex items-center gap-3 py-2.5 hover:text-brand-700">
                    <Avatar name={fullName(r)} seed={r.id} size="sm" /><span className="min-w-0 flex-1 truncate text-sm font-medium">{fullName(r)}</span>
                    <span className="text-xs text-slate-400">{r.employeeCode}{!r.isActive && ' · inactive'}</span>
                  </Link></li>
                ))}
              </ul>
            ) : <p className="py-4 text-center text-sm text-slate-400">No direct reports.</p>}
          </Card>
        </div>
      )}

      {tab === 'Job' && (
        <div className="grid gap-5 md:grid-cols-2">
          <Card title="Employment">
            <dl className="divide-y divide-slate-100">
              <Field label="Employee ID" mono>{emp.employeeCode}</Field>
              <Field label="Job title">{emp.designation?.title}</Field>
              <Field label="Department">{emp.department?.name}</Field>
              <Field label="Team">{emp.team?.name}</Field>
              <Field label="Employment type">{categoryLabel(emp.category)}</Field>
              <Field label="Joined" mono>{fmtDate(emp.joiningDate)}</Field>
            </dl>
          </Card>
          <Card title="Reporting">
            <dl className="divide-y divide-slate-100">
              <Field label="Reports to">{emp.manager ? <Link to={`/employees/${emp.manager.id}`} className="text-brand-700 hover:underline">{fullName(emp.manager)}</Link> : null}</Field>
              <Field label="Location">{emp.location?.name}</Field>
            </dl>
          </Card>
        </div>
      )}

      {tab === 'Personal' && hasPersonal && (
        <Card title="Personal details" action={<span className="text-xs text-slate-400">Visible to HR and to {isSelf ? 'you' : 'the employee'} only</span>}>
          <dl className="grid divide-y divide-slate-100 md:grid-cols-2 md:gap-x-10 md:divide-y-0">
            <Field label="Date of birth" mono>{fmtDate(emp.dateOfBirth)}</Field>
            <Field label="Gender">{emp.gender}</Field>
            <Field label="Address">{emp.address}</Field>
            <Field label="Phone">{emp.phone}</Field>
          </dl>
        </Card>
      )}

      {tab === 'Access' && (
        <Card title="Sign-in">
          {emp.user ? (
            <dl className="divide-y divide-slate-100">
              <Field label="Login email">{emp.user.email}</Field>
              <Field label="Role">{emp.user.role.name}</Field>
              <Field label="Login status">{emp.user.isActive ? <span className="text-green-700">Enabled</span> : <span className="text-red-600">Disabled</span>}</Field>
            </dl>
          ) : (
            <div className="flex flex-col items-start gap-3 py-2 text-sm text-slate-500">
              <p>This person does not have a login yet.</p>
              {can('users.manage') && <button onClick={() => setAccount(true)} className="btn btn-secondary btn-sm"><KeyRound size={13} /> Create login</button>}
            </div>
          )}
        </Card>
      )}

      {tab === 'Documents' && (
        <Card title="Documents" action={<Link to="/documents" className="text-xs font-medium text-brand-700 hover:underline">Open document library</Link>}>
          {!docs ? <p className="loading">Loading…</p> : docs.length === 0 ? <p className="py-6 text-center text-sm text-slate-400">No documents on file for this person.</p> : (
            <ul className="divide-y divide-slate-100">
              {docs.map((d) => (
                <li key={d.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <FileText size={16} className="shrink-0 text-slate-400" />
                  <span className="min-w-0 flex-1 truncate font-medium text-slate-700">{d.title}</span>
                  <span className="text-xs text-slate-400">{fmtDate(d.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {account && <AccountModal employee={emp} onClose={() => setAccount(false)} onDone={() => { setAccount(false); load(); }} />}
      {confirm && (
        <ConfirmDialog title={emp.isActive ? 'Deactivate employee' : 'Activate employee'} confirmLabel={emp.isActive ? 'Deactivate' : 'Activate'} busy={busy} onConfirm={toggle} onCancel={() => setConfirm(false)}
          message={emp.isActive ? `Deactivate ${fullName(emp)}? Their sign-in is disabled immediately, and the record is kept.` : `Activate ${fullName(emp)}? Their sign-in is enabled again.`} />
      )}
    </div>
  );
}
