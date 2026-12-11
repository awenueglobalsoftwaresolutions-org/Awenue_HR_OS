import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, ChevronLeft, ChevronRight, Pencil, Plus, Search, X } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import Avatar from '../../components/ui/Avatar.jsx';
import { fullName, inputCls } from '../../lib/constants.js';
import { todayISO } from '../../lib/dates.js';
import Pager from '../../components/ui/Pager.jsx';
import UnlinkedEmployeeNotice from '../../components/common/UnlinkedEmployeeNotice.jsx';

const today = todayISO;
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dayLabel = (s) => new Date(`${s}T00:00:00Z`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const cellText = (c) => (c == null ? '—' : c.off ? 'Off' : c.shift.code);
const cellBadge = (c) => (
  c == null
    ? 'text-slate-300'
    : c.off
      ? 'inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500'
      : 'inline-block rounded-md bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700 ring-1 ring-inset ring-brand-200/70'
);
const shiftLabel = (s) => `${s.name} (${s.startTime}–${s.endTime})`;

function ShiftsPanel({ canManage }) {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api('/shifts?includeInactive=true').then(setItems).catch((e) => toast.error(e.message)), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const open = (s) => setForm(s ? { ...s, error: '' } : { name: '', code: '', startTime: '09:00', endTime: '18:00', breakMinutes: 60, graceMinutes: 10, isActive: true, error: '' });
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    const body = { name: form.name.trim(), code: form.code.trim(), startTime: form.startTime, endTime: form.endTime, breakMinutes: Number(form.breakMinutes), graceMinutes: Number(form.graceMinutes), isActive: form.isActive };
    try {
      await api(form.id ? `/shifts/${form.id}` : '/shifts', { method: form.id ? 'PATCH' : 'POST', body });
      toast.success('Shift saved'); setForm(null); load();
    } catch (err) { setForm((f) => ({ ...f, error: err.details?.map((d) => d.message).join('; ') || err.message })); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      {canManage && <div className="flex justify-end"><button onClick={() => open(null)} className="btn btn-primary"><Plus size={16} /> Add shift</button></div>}
      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>{['Name', 'Code', 'Hours', 'Break', 'Grace', 'Status', ''].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {!items && <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400 loading-cell">Loading…</td></tr>}
            {items?.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">No shifts yet.</td></tr>}
            {items?.map((s) => (
              <tr key={s.id} className="border-b border-slate-100 last:border-0">
                <td className="px-4 py-3 font-medium text-slate-900">{s.name}</td>
                <td className="px-4 py-3"><span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-700">{s.code}</span></td>
                <td className="px-4 py-3 tabular-nums text-slate-700">{s.startTime} – {s.endTime}</td>
                <td className="px-4 py-3 tabular-nums text-slate-600">{s.breakMinutes} min</td>
                <td className="px-4 py-3 tabular-nums text-slate-600">{s.graceMinutes} min</td>
                <td className="px-4 py-3"><StatusBadge active={s.isActive} /></td>
                <td className="px-4 py-3 text-right">{canManage && <button onClick={() => open(s)} className="icon-btn h-8 w-8" aria-label="Edit"><Pencil size={15} /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {form && (
        <Modal title={form.id ? 'Edit shift' : 'Add shift'} onClose={() => setForm(null)}>
          <form onSubmit={save} className="space-y-4">
            {form.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{form.error}</p>}
            <div className="grid grid-cols-2 gap-3">
              <label className="col-span-2 block text-sm"><span className="mb-1 block text-slate-600">Name *</span><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} /></label>
              <label className="block text-sm"><span className="mb-1 block text-slate-600">Code *</span><input required maxLength={10} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className={inputCls} /></label>
              <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Active</label>
              <label className="block text-sm"><span className="mb-1 block text-slate-600">Starts *</span><input required type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} className={inputCls} /></label>
              <label className="block text-sm"><span className="mb-1 block text-slate-600">Ends *</span><input required type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} className={inputCls} /></label>
              <label className="block text-sm"><span className="mb-1 block text-slate-600">Break (minutes)</span><input type="number" min="0" max="240" value={form.breakMinutes} onChange={(e) => setForm({ ...form, breakMinutes: e.target.value })} className={inputCls} /></label>
              <label className="block text-sm"><span className="mb-1 block text-slate-600">Late grace (minutes)</span><input type="number" min="0" max="120" value={form.graceMinutes} onChange={(e) => setForm({ ...form, graceMinutes: e.target.value })} className={inputCls} /></label>
            </div>
            <p className="text-xs text-slate-400">Check-ins after start plus grace are recorded as late. Shifts ending before they start run overnight.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setForm(null)} className="btn btn-secondary">Cancel</button>
              <button disabled={busy} className="btn btn-primary">{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function AssignModal({ employees, shifts, from, to, onClose, onDone }) {
  const toast = useToast();
  const [v, setV] = useState({ shiftId: shifts[0]?.id ?? 'OFF', from, to, onlyWorkingDays: true });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const r = await api('/schedule/assign', { method: 'PUT', body: { employeeIds: employees.map((x) => x.employee.id), shiftId: v.shiftId === 'OFF' ? null : v.shiftId, from: v.from, to: v.to, onlyWorkingDays: v.onlyWorkingDays } });
      toast.success(`Updated ${r.entries} day entries for ${r.employees} employee(s)`); onDone();
    } catch (err) { setError(err.details?.map((d) => d.message).join('; ') || err.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={`Assign to ${employees.length} employee(s)`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <label className="block text-sm"><span className="mb-1 block text-slate-600">Shift</span>
          <select value={v.shiftId} onChange={(e) => setV({ ...v, shiftId: e.target.value })} className={inputCls}>
            {shifts.map((s) => <option key={s.id} value={s.id}>{shiftLabel(s)}</option>)}
            <option value="OFF">Week off</option>
          </select></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm"><span className="mb-1 block text-slate-600">From</span><input required type="date" value={v.from} onChange={(e) => setV({ ...v, from: e.target.value })} className={inputCls} /></label>
          <label className="block text-sm"><span className="mb-1 block text-slate-600">To</span><input required type="date" min={v.from} value={v.to} onChange={(e) => setV({ ...v, to: e.target.value })} className={inputCls} /></label>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.onlyWorkingDays} onChange={(e) => setV({ ...v, onlyWorkingDays: e.target.checked })} /> Skip non-working days (per Company Settings)</label>
        <p className="text-xs text-slate-400">Existing entries in this range for these employees are replaced.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button disabled={busy} className="btn btn-primary">{busy ? 'Saving…' : 'Assign'}</button>
        </div>
      </form>
    </Modal>
  );
}

function RosterPanel() {
  const toast = useToast();
  const [from, setFrom] = useState(today());
  const [span, setSpan] = useState(14);
  const [dept, setDept] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [departments, setDepartments] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [data, setData] = useState(null);
  const [picked, setPicked] = useState({});
  const [assign, setAssign] = useState(false);
  const to = addDays(from, span - 1);

  useEffect(() => {
    api('/org/departments?limit=200').then((d) => setDepartments(d.items)).catch(() => {});
    api('/shifts').then(setShifts).catch(() => {});
  }, []);
  useEffect(() => { setPage(1); }, [from, span, dept, q]);
  const load = useCallback(() => {
    const p = new URLSearchParams({ from, to, page, limit: 15 });
    if (dept) p.set('departmentId', dept);
    if (q) p.set('q', q);
    api(`/schedule/roster?${p}`).then(setData).catch((e) => toast.error(e.message));
  }, [from, to, page, dept, q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const chosen = data?.items.filter((i) => picked[i.employee.id]) ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / 15)) : 1;
  const todayStr = today();

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-2.5 p-2.5 xl:flex-nowrap">
        <div className="inline-flex h-9 shrink-0 items-center gap-0.5 rounded-xl border border-slate-200/90 bg-slate-50/80 p-0.5">
          <button type="button" onClick={() => setFrom(addDays(from, -span))} className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-white hover:text-slate-900 hover:shadow-sm" aria-label="Previous"><ChevronLeft size={15} /></button>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-7 bg-transparent px-1.5 text-xs font-medium text-slate-700 focus:outline-none" aria-label="Start date" />
          <button type="button" onClick={() => setFrom(addDays(from, span))} className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-white hover:text-slate-900 hover:shadow-sm" aria-label="Next"><ChevronRight size={15} /></button>
          <button type="button" onClick={() => setFrom(todayStr)} className="h-7 rounded-lg px-2 text-xs font-medium text-slate-600 transition-colors hover:bg-white hover:text-slate-900 hover:shadow-sm">Today</button>
        </div>

        <div className="inline-flex h-9 shrink-0 items-center rounded-xl bg-slate-100/90 p-1" role="group" aria-label="Date range">
          {[7, 14, 28].map((n) => (
            <button key={n} type="button" onClick={() => setSpan(n)} className={`h-7 rounded-lg px-2.5 text-xs font-medium transition-all ${span === n ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
              {n}d
            </button>
          ))}
        </div>

        <select value={dept} onChange={(e) => setDept(e.target.value)} className="h-9 shrink-0 rounded-xl border border-slate-200/90 bg-slate-50/80 px-3 text-sm text-slate-700 transition-all hover:border-slate-300 focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/15" aria-label="Department">
          <option value="">All departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>

        <div className="relative min-w-[12rem] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search employee by name or ID…" className="h-9 w-full rounded-xl border border-slate-200/90 bg-slate-50/80 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 transition-all focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/15" aria-label="Search employee" />
          {q && (
            <button type="button" onClick={() => setQ('')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700" aria-label="Clear search">
              <X size={13} />
            </button>
          )}
        </div>

        <button type="button" disabled={!chosen.length} onClick={() => setAssign(true)} className="btn btn-primary btn-sm h-9 shrink-0 rounded-xl px-4">
          <CalendarClock size={14} /> Assign {chosen.length ? `(${chosen.length})` : ''}
        </button>
      </div>

      <div className="table-card">
        <table className="w-full whitespace-nowrap text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50/90 uppercase tracking-wider text-slate-500">
            <tr>
              <th className="w-8 px-3 py-3" />
              <th className="sticky left-0 z-10 bg-slate-50/95 px-3 py-3 font-semibold">Employee</th>
              {data?.dates.map((d) => (
                <th key={d} className={`px-2 py-3 text-center font-semibold ${d === todayStr ? 'bg-brand-50/80 text-brand-700' : ''}`}>
                  {dayLabel(d)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {!data && <tr><td colSpan={16} className="px-4 py-10 text-center text-slate-400 loading-cell">Loading…</td></tr>}
            {data?.items.length === 0 && <tr><td colSpan={16} className="px-4 py-10 text-center text-slate-400">No employees found.</td></tr>}
            {data?.items.map((i) => (
              <tr key={i.employee.id} className="border-b border-slate-100 last:border-0">
                <td className="px-3 py-2.5"><input type="checkbox" checked={!!picked[i.employee.id]} onChange={(e) => setPicked({ ...picked, [i.employee.id]: e.target.checked ? i : undefined })} /></td>
                <td className="sticky left-0 z-10 bg-white px-3 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={fullName(i.employee)} seed={i.employee.id} employeeId={i.employee.id} size="sm" className="h-7 w-7" />
                    <div>
                      <p className="text-sm font-medium text-slate-900">{fullName(i.employee)}</p>
                      <p className="text-[11px] text-slate-400">{i.employee.employeeCode}</p>
                    </div>
                  </div>
                </td>
                {data.dates.map((d) => (
                  <td key={d} className={`px-2 py-2.5 text-center ${d === todayStr ? 'bg-brand-50/30' : ''}`}>
                    <span className={cellBadge(i.days[d])}>{cellText(i.days[d])}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>{data?.total ?? 0} employees · Off = week off, — = not scheduled</span>
        <Pager page={page} pages={pages} onChange={setPage} />
      </div>

      {assign && <AssignModal employees={chosen} shifts={shifts} from={from} to={to} onClose={() => setAssign(false)} onDone={() => { setAssign(false); setPicked({}); load(); }} />}
    </div>
  );
}

function MySchedule() {
  const { user } = useAuth();
  const toast = useToast();
  const [from] = useState(today());
  const to = addDays(from, 13);
  const [data, setData] = useState(null);
  const linked = !!user?.employeeId;
  useEffect(() => { if (linked) api(`/schedule/my?from=${from}&to=${to}`).then(setData).catch((e) => toast.error(e.message)); }, [from, to, linked]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!linked) return <UnlinkedEmployeeNotice feature="your shift schedule" />;
  if (!data) return <p className="loading">Loading…</p>;
  const byDate = Object.fromEntries(data.days.map((d) => [d.date, d]));
  const dates = Array.from({ length: 14 }, (_, i) => addDays(from, i));
  return (
    <div className="card w-full overflow-hidden">
      <ul className="divide-y divide-slate-100">
        {dates.map((d) => {
          const e = byDate[d];
          return (
            <li key={d} className={`flex items-center justify-between px-5 py-3 text-sm ${d === from ? 'bg-brand-50/50' : ''}`}>
              <span className="font-medium text-slate-800">
                {dayLabel(d)}
                {d === from && <span className="ml-2 rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-semibold text-brand-700">Today</span>}
              </span>
              <span className={e?.off ? 'rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-500' : e ? 'rounded-md bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700' : 'text-xs text-slate-300'}>
                {e ? (e.off ? 'Week off' : `${e.shift.name} · ${e.shift.startTime}–${e.shift.endTime}`) : 'Not scheduled'}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function Shifts() {
  const { can } = useAuth();
  const readable = can('shifts.read') || can('shifts.manage');
  const tabs = [readable && 'Roster', readable && 'Shift patterns', can('shifts.self') && 'My schedule'].filter(Boolean);
  const [tab, setTab] = useState(tabs[0]);
  if (!tabs.length) return <p className="text-slate-500">You do not have access to this module.</p>;
  return (
    <div className="w-full space-y-5">
      <header>
        <h1 className="page-title">Shift &amp; Schedule</h1>
        <p className="page-subtitle">Manage shift patterns, team rosters, and your upcoming schedule.</p>
      </header>
      <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
        {tabs.map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`tab ${tab === t ? 'tab-active' : ''}`}>{t}</button>
        ))}
      </div>
      {tab === 'Roster' && <RosterPanel />}
      {tab === 'Shift patterns' && <ShiftsPanel canManage={can('shifts.manage')} />}
      {tab === 'My schedule' && <MySchedule />}
    </div>
  );
}
