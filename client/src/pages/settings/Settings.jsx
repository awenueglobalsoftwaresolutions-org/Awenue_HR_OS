import { useEffect, useMemo, useState } from 'react';
import { Settings as SettingsIcon } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import { inputCls } from '../../lib/constants.js';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const FALLBACK_TZ = ['UTC', 'Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Australia/Sydney'];

function Field({ label, children, hint }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-slate-600">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-400">{hint}</span>}
    </label>
  );
}

export default function Settings() {
  const { can } = useAuth();
  const toast = useToast();
  const canEdit = can('settings.manage');
  const [s, setS] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { api('/settings').then(setS).catch((e) => toast.error(e.message)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const timezones = useMemo(() => (typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : FALLBACK_TZ), []);

  if (!s) return <p className="loading">Loading…</p>;
  const set = (section, key) => (e) => setS((x) => ({ ...x, [section]: { ...x[section], [key]: e.target.value } }));
  const toggleDay = (d) => setS((x) => ({ ...x, workweek: { ...x.workweek, workingDays: x.workweek.workingDays.includes(d) ? x.workweek.workingDays.filter((n) => n !== d) : [...x.workweek.workingDays, d] } }));

  const save = async (e) => {
    e.preventDefault(); setSaving(true); setError('');
    const nul = (v) => (typeof v === 'string' && v.trim() === '' ? null : v);
    const body = {
      company: { ...Object.fromEntries(Object.entries(s.company).map(([k, v]) => [k, k === 'name' ? v.trim() : nul(v)])) },
      workweek: { workingDays: s.workweek.workingDays, standardDailyHours: Number(s.workweek.standardDailyHours) },
      general: { timezone: s.general.timezone, fiscalYearStartMonth: Number(s.general.fiscalYearStartMonth), employeeIdPrefix: s.general.employeeIdPrefix },
    };
    try {
      setS(await api('/settings', { method: 'PUT', body }));
      toast.success('Settings saved');
      window.dispatchEvent(new CustomEvent('company-updated', { detail: body.company.name }));
    } catch (err) { setError(err.details?.map((d) => `${d.path}: ${d.message}`).join('; ') || err.message); window.scrollTo({ top: 0, behavior: 'smooth' }); } finally { setSaving(false); }
  };

  const card = 'card space-y-4 p-5';
  return (
    <form onSubmit={save} className="mx-auto max-w-3xl space-y-5 animate-fade-up">
      <PageHeader icon={SettingsIcon} title="Company Settings" subtitle="Company profile, work week hours, timezone, and employee ID prefix." />
      {!canEdit && <p className="rounded-xl border border-ink-100 bg-white px-4 py-3 text-sm text-ink-600">You can view these settings but not change them.</p>}
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <fieldset disabled={!canEdit} className="space-y-6">
        <section className={card}>
          <h2 className="font-medium">Company</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Company name *"><input required value={s.company.name} onChange={set('company', 'name')} className={inputCls} /></Field>
            <Field label="Legal name"><input value={s.company.legalName ?? ''} onChange={set('company', 'legalName')} className={inputCls} /></Field>
            <Field label="Email"><input type="email" value={s.company.email ?? ''} onChange={set('company', 'email')} className={inputCls} /></Field>
            <Field label="Phone"><input value={s.company.phone ?? ''} onChange={set('company', 'phone')} className={inputCls} /></Field>
            <Field label="Website"><input value={s.company.website ?? ''} onChange={set('company', 'website')} className={inputCls} /></Field>
            <Field label="Country"><input value={s.company.country ?? ''} onChange={set('company', 'country')} className={inputCls} /></Field>
          </div>
          <Field label="Address"><input value={s.company.address ?? ''} onChange={set('company', 'address')} className={inputCls} /></Field>
        </section>

        <section className={card}>
          <h2 className="font-medium">Work week</h2>
          <div className="flex flex-wrap gap-2">
            {DAYS.map((d, i) => (
              <label key={d} className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm ${s.workweek.workingDays.includes(i) ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-500'}`}>
                <input type="checkbox" className="sr-only" checked={s.workweek.workingDays.includes(i)} onChange={() => toggleDay(i)} />{d}
              </label>
            ))}
          </div>
          <div className="max-w-xs">
            <Field label="Standard working hours per day">
              <input type="number" min="1" max="24" step="0.5" value={s.workweek.standardDailyHours} onChange={set('workweek', 'standardDailyHours')} className={inputCls} />
            </Field>
          </div>
        </section>

        <section className={card}>
          <h2 className="font-medium">General</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Timezone">
              <select value={s.general.timezone} onChange={set('general', 'timezone')} className={inputCls}>
                {(timezones.includes(s.general.timezone) ? timezones : [s.general.timezone, ...timezones]).map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Fiscal year starts in">
              <select value={s.general.fiscalYearStartMonth} onChange={set('general', 'fiscalYearStartMonth')} className={inputCls}>
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </Field>
            <Field label="Employee ID prefix" hint="Applies to employees created from now on; existing IDs do not change.">
              <input value={s.general.employeeIdPrefix} maxLength={10} onChange={set('general', 'employeeIdPrefix')} className={inputCls} />
            </Field>
          </div>
        </section>
      </fieldset>

      {canEdit && <button disabled={saving} className="btn btn-primary">{saving ? 'Saving…' : 'Save settings'}</button>}
    </form>
  );
}
