import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, KeyRound, Pencil, Power } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { ConfirmDialog, Modal } from '../../components/ui/Modal.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import { categoryLabel, fmtDate, fullName, inputCls } from '../../lib/constants.js';

function Row({ label, children }) {
  return (
    <div className="flex justify-between gap-4 border-b border-ink-100 py-2.5 text-sm last:border-0">
      <dt className="text-ink-500">{label}</dt>
      <dd className="text-right font-medium text-ink-900">{children ?? '—'}</dd>
    </div>
  );
}

export default function EmployeeProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { can } = useAuth();
  const [emp, setEmp] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [loginModal, setLoginModal] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api(`/employees/${id}`).then(setEmp).catch((e) => { toast.error(e.message); navigate('/employees'); }), [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  if (!emp) return <p className="loading">Loading…</p>;

  const toggle = async () => {
    setBusy(true);
    try {
      await api(`/employees/${id}/${emp.isActive ? 'deactivate' : 'activate'}`, { method: 'POST' });
      toast.success(emp.isActive ? 'Employee deactivated' : 'Employee activated');
      setConfirm(false); load();
    } catch (e) { toast.error(e.message); setConfirm(false); } finally { setBusy(false); }
  };

  const openLogin = async () => {
    try { setLoginModal({ roles: await api('/employees/lookup/roles'), roleId: '', password: '', error: '' }); } catch (e) { toast.error(e.message); }
  };
  const createLogin = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      await api(`/employees/${id}/account`, { method: 'POST', body: { roleId: loginModal.roleId, password: loginModal.password } });
      toast.success('Login created'); setLoginModal(null); load();
    } catch (err) { setLoginModal((m) => ({ ...m, error: err.details?.map((d) => d.message).join('; ') || err.message })); } finally { setBusy(false); }
  };

  const hasPersonal = 'dateOfBirth' in emp;
  const initials = `${emp.firstName?.[0] ?? ''}${emp.lastName?.[0] ?? ''}`.toUpperCase();

  return (
    <div className="mx-auto max-w-4xl space-y-5 animate-fade-up">
      <Link to="/employees" className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-900">
        <ChevronLeft className="h-4 w-4" /> Employees
      </Link>

      <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex items-center gap-4">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-brand-50 font-display text-xl font-bold text-brand-700 ring-1 ring-brand-100">
            {initials}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="page-title">{fullName(emp)}</h1>
              <StatusBadge active={emp.isActive} />
            </div>
            <p className="mt-1 text-sm text-ink-500">
              {emp.employeeCode} · {emp.designation?.title ?? 'No designation'}{emp.department ? ` · ${emp.department.name}` : ''}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          {can('employees.update') && (
            <Link to={`/employees/${id}/edit`} className="btn btn-outline"><Pencil size={15} /> Edit</Link>
          )}
          {can('employees.deactivate') && (
            <button onClick={() => setConfirm(true)} className="btn btn-outline">
              <Power size={15} /> {emp.isActive ? 'Deactivate' : 'Activate'}
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-2 text-[15px] font-semibold text-ink-900">Employment</h2>
          <dl>
            <Row label="Category">{categoryLabel(emp.category)}</Row>
            <Row label="Joined">{fmtDate(emp.joiningDate)}</Row>
            <Row label="Department">{emp.department?.name}</Row>
            <Row label="Team">{emp.team?.name}</Row>
            <Row label="Location">{emp.location?.name}</Row>
            <Row label="Reports to">{emp.manager ? <Link className="text-brand-600 hover:text-brand-800 hover:underline" to={`/employees/${emp.manager.id}`}>{fullName(emp.manager)}</Link> : null}</Row>
          </dl>
        </section>

        <section className="card p-5">
          <h2 className="mb-2 text-[15px] font-semibold text-ink-900">Contact &amp; personal</h2>
          <dl>
            <Row label="Work email">{emp.workEmail}</Row>
            <Row label="Phone">{emp.phone}</Row>
            {hasPersonal && <Row label="Date of birth">{fmtDate(emp.dateOfBirth)}</Row>}
            {hasPersonal && <Row label="Gender">{emp.gender}</Row>}
            {hasPersonal && <Row label="Address">{emp.address}</Row>}
          </dl>
        </section>

        <section className="card p-5">
          <h2 className="mb-2 text-[15px] font-semibold text-ink-900">Direct reports ({emp.reports?.length ?? 0})</h2>
          {emp.reports?.length ? (
            <ul className="divide-y divide-ink-100 text-sm">
              {emp.reports.map((r) => (
                <li key={r.id} className="flex justify-between py-2">
                  <Link to={`/employees/${r.id}`} className="font-medium text-brand-600 hover:text-brand-800 hover:underline">{fullName(r)}</Link>
                  <span className="tabular-nums text-xs text-ink-400">{r.employeeCode}{!r.isActive && ' · inactive'}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-ink-400">No direct reports.</p>}
        </section>

        <section className="card p-5">
          <h2 className="mb-2 text-[15px] font-semibold text-ink-900">System access</h2>
          {emp.user ? (
            <dl>
              <Row label="Login">{emp.user.email}</Row>
              <Row label="Role">{emp.user.role.name}</Row>
              <Row label="Login status">{emp.user.isActive ? 'Enabled' : 'Disabled'}</Row>
            </dl>
          ) : (
            <div className="space-y-3 text-sm text-ink-500">
              <p>No login account.</p>
              {can('users.manage') && (
                <button onClick={openLogin} className="btn btn-outline"><KeyRound size={15} /> Create login</button>
              )}
            </div>
          )}
        </section>
      </div>

      {confirm && (
        <ConfirmDialog title={`${emp.isActive ? 'Deactivate' : 'Activate'} employee`} confirmLabel={emp.isActive ? 'Deactivate' : 'Activate'} busy={busy}
          message={emp.isActive ? `Deactivate ${fullName(emp)}? Their login (if any) is disabled immediately.` : `Activate ${fullName(emp)}? Their login (if any) is enabled again.`}
          onConfirm={toggle} onCancel={() => setConfirm(false)} />
      )}

      {loginModal && (
        <Modal title="Create login" onClose={() => setLoginModal(null)}>
          <form onSubmit={createLogin} className="space-y-4">
            {loginModal.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{loginModal.error}</p>}
            <p className="text-sm text-ink-500">Login email: {emp.workEmail}</p>
            <select required value={loginModal.roleId} onChange={(e) => setLoginModal({ ...loginModal, roleId: e.target.value })} className={inputCls}>
              <option value="">Select role…</option>
              {loginModal.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <input required minLength={10} type="password" autoComplete="new-password" placeholder="Temporary password (min 10 characters)"
              value={loginModal.password} onChange={(e) => setLoginModal({ ...loginModal, password: e.target.value })} className={inputCls} />
            <div className="flex justify-end gap-2 border-t border-ink-100 pt-4">
              <button type="button" onClick={() => setLoginModal(null)} className="btn btn-ghost">Cancel</button>
              <button disabled={busy} className="btn btn-primary">{busy ? 'Creating…' : 'Create login'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
