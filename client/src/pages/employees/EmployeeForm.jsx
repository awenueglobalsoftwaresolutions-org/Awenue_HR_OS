import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, UserPlus } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import ManagerPicker from '../../components/ManagerPicker.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import { CATEGORIES, GENDERS, inputCls } from '../../lib/constants.js';

const EMPTY = {
  firstName: '', lastName: '', workEmail: '', phone: '', dateOfBirth: '', gender: '', address: '',
  category: 'FULL_TIME', joiningDate: '', departmentId: '', designationId: '', teamId: '', locationId: '',
};

function Field({ label, required, children }) {
  return (
    <label className="block">
      <span className="label">{label}{required && ' *'}</span>
      {children}
    </label>
  );
}

export default function EmployeeForm() {
  const { id } = useParams();
  const editing = !!id;
  const navigate = useNavigate();
  const toast = useToast();
  const { can } = useAuth();

  const [v, setV] = useState(EMPTY);
  const [manager, setManager] = useState(null);
  const [account, setAccount] = useState({ enabled: false, roleId: '', password: '' });
  const [opts, setOpts] = useState({ departments: [], designations: [], locations: [], teams: [], roles: [] });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(editing);

  const set = (k) => (e) => setV((s) => ({ ...s, [k]: e.target.value }));

  useEffect(() => {
    Promise.all([
      api('/org/departments?limit=200'), api('/org/designations?limit=200'), api('/org/locations?limit=200'),
      !editing && can('users.manage') ? api('/employees/lookup/roles') : Promise.resolve([]),
    ]).then(([d, g, l, roles]) => setOpts((o) => ({ ...o, departments: d.items, designations: g.items, locations: l.items, roles })))
      .catch((e) => toast.error(e.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!editing) return;
    api(`/employees/${id}`).then((e) => {
      setV(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, k.endsWith('Date') || k === 'dateOfBirth' ? (e[k] || '').slice(0, 10) : e[k] ?? ''])));
      setManager(e.manager ? { ...e.manager } : null);
    }).catch((e) => { toast.error(e.message); navigate('/employees'); }).finally(() => setLoading(false));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!v.departmentId) { setOpts((o) => ({ ...o, teams: [] })); return; }
    api(`/org/teams?limit=200&departmentId=${v.departmentId}`).then((d) => setOpts((o) => ({ ...o, teams: d.items }))).catch(() => {});
  }, [v.departmentId]);

  const changeDepartment = (e) => setV((s) => ({ ...s, departmentId: e.target.value, teamId: '' }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const nul = (x) => (x === '' ? null : x);
    const body = {
      firstName: v.firstName.trim(), lastName: v.lastName.trim(), workEmail: v.workEmail.trim(), category: v.category,
      joiningDate: v.joiningDate, phone: nul(v.phone.trim()), dateOfBirth: nul(v.dateOfBirth), gender: nul(v.gender),
      address: nul(v.address.trim()), departmentId: nul(v.departmentId), designationId: nul(v.designationId),
      teamId: nul(v.teamId), locationId: nul(v.locationId), managerId: manager?.id ?? null,
    };
    if (!editing && account.enabled) body.account = { roleId: account.roleId, password: account.password };
    setSaving(true);
    try {
      const saved = await api(editing ? `/employees/${id}` : '/employees', { method: editing ? 'PATCH' : 'POST', body });
      toast.success(editing ? 'Employee updated' : `Employee created (${saved.employeeCode})`);
      navigate(`/employees/${saved.id}`);
    } catch (err) {
      setError(err.details?.map((d) => `${d.path}: ${d.message}`).join('; ') || err.message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally { setSaving(false); }
  };

  if (loading) return <p className="loading">Loading…</p>;

  const section = 'card space-y-4 p-5';
  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl space-y-5 animate-fade-up">
      <Link to={editing ? `/employees/${id}` : '/employees'} className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-900">
        <ChevronLeft className="h-4 w-4" /> {editing ? 'Back to profile' : 'Employees'}
      </Link>
      <PageHeader icon={UserPlus} title={editing ? 'Edit employee' : 'Add employee'} subtitle="Personal details, organization placement, and system access." />
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <section className={section}>
        <h2 className="text-[15px] font-semibold text-ink-900">Personal information</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First name" required><input required value={v.firstName} onChange={set('firstName')} className={inputCls} /></Field>
          <Field label="Last name" required><input required value={v.lastName} onChange={set('lastName')} className={inputCls} /></Field>
          <Field label="Work email" required><input required type="email" value={v.workEmail} onChange={set('workEmail')} className={inputCls} /></Field>
          <Field label="Phone"><input value={v.phone} onChange={set('phone')} className={inputCls} /></Field>
          <Field label="Date of birth"><input type="date" value={v.dateOfBirth} onChange={set('dateOfBirth')} className={inputCls} /></Field>
          <Field label="Gender">
            <select value={v.gender} onChange={set('gender')} className={inputCls}>
              <option value="">Not specified</option>
              {GENDERS.map((g) => <option key={g}>{g}</option>)}
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Address"><input value={v.address} onChange={set('address')} className={inputCls} /></Field>
          </div>
        </div>
      </section>

      <section className={section}>
        <h2 className="text-[15px] font-semibold text-ink-900">Employment</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" required>
            <select required value={v.category} onChange={set('category')} className={inputCls}>
              {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </Field>
          <Field label="Joining date" required><input required type="date" value={v.joiningDate} onChange={set('joiningDate')} className={inputCls} /></Field>
          <Field label="Department">
            <select value={v.departmentId} onChange={changeDepartment} className={inputCls}>
              <option value="">None</option>
              {opts.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field label="Team">
            <select value={v.teamId} onChange={set('teamId')} disabled={!v.departmentId} className={inputCls}>
              <option value="">{v.departmentId ? 'None' : 'Select a department first'}</option>
              {opts.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
          <Field label="Designation">
            <select value={v.designationId} onChange={set('designationId')} className={inputCls}>
              <option value="">None</option>
              {opts.designations.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
            </select>
          </Field>
          <Field label="Location">
            <select value={v.locationId} onChange={set('locationId')} className={inputCls}>
              <option value="">None</option>
              {opts.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Reporting manager"><ManagerPicker value={manager} onChange={setManager} excludeId={id} /></Field>
          </div>
        </div>
      </section>

      {!editing && can('users.manage') && (
        <section className={section}>
          <label className="flex items-center gap-2 text-sm font-medium text-ink-900">
            <input type="checkbox" checked={account.enabled} onChange={(e) => setAccount({ ...account, enabled: e.target.checked })} />
            Create a login for this employee
          </label>
          {account.enabled && (
            <div className="grid gap-4 border-t border-ink-100 pt-4 sm:grid-cols-2">
              <Field label="Role" required>
                <select required value={account.roleId} onChange={(e) => setAccount({ ...account, roleId: e.target.value })} className={inputCls}>
                  <option value="">Select…</option>
                  {opts.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </Field>
              <Field label="Temporary password (min 10 characters)" required>
                <input required minLength={10} type="password" autoComplete="new-password" value={account.password}
                  onChange={(e) => setAccount({ ...account, password: e.target.value })} className={inputCls} />
              </Field>
              <p className="text-xs text-ink-500 sm:col-span-2">The login email is the work email above.</p>
            </div>
          )}
        </section>
      )}

      <div className="flex justify-end gap-2 border-t border-ink-100 pt-4">
        <Link to={editing ? `/employees/${id}` : '/employees'} className="btn btn-ghost">Cancel</Link>
        <button disabled={saving} className="btn btn-primary">
          {saving ? 'Saving…' : editing ? 'Save changes' : 'Create employee'}
        </button>
      </div>
    </form>
  );
}
