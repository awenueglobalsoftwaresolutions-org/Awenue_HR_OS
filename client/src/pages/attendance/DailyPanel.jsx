import { useCallback, useEffect, useState } from 'react';
import { Pencil, Search } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useToast } from '../../components/ui/Toast.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { fullName, inputCls } from '../../lib/constants.js';
import { todayISO } from '../../lib/dates.js';
import { StatusPill, hm, fmtMinutes } from './shared.jsx';
import Pager from '../../components/ui/Pager.jsx';

const LIMIT = 20;
const STATUSES = ['PRESENT', 'HALF_DAY', 'ABSENT', 'LEAVE'];

export default function DailyPanel() {
  const toast = useToast();
  const today = todayISO();
  const [date, setDate] = useState(today);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [edit, setEdit] = useState(null); // { item, checkIn, checkOut, status, note, error }
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    const p = new URLSearchParams({ date, page, limit: LIMIT });
    if (q) p.set('q', q);
    api(`/attendance/daily?${p}`).then(setData).catch((e) => toast.error(e.message));
  }, [date, page, q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPage(1); }, [date, q]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const toHHMM = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: data.timezone }) : '');
  const openEdit = (item) => setEdit({ item, checkIn: toHHMM(item.checkIn), checkOut: toHHMM(item.checkOut), status: STATUSES.includes(item.status) ? item.status : 'PRESENT', note: '', error: '' });

  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    const body = { employeeId: edit.item.employee.id, date, note: edit.note.trim(), checkIn: edit.checkIn || null, checkOut: edit.checkOut || null };
    if (!edit.checkIn) body.status = edit.status;
    try {
      await api('/attendance/manual', { method: 'POST', body });
      toast.success('Attendance saved'); setEdit(null); load();
    } catch (err) { setEdit((s) => ({ ...s, error: err.details?.map((d) => d.message).join('; ') || err.message })); } finally { setBusy(false); }
  };

  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;
  const c = data?.counts ?? {};
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className={`${inputCls} w-44`} />
        <div className="relative">
          <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search employee…" className={`${inputCls} w-64 pl-9`} />
        </div>
        {data && <p className="ml-auto text-sm text-slate-500">
          {['PRESENT', 'HALF_DAY', 'ABSENT', 'LEAVE'].map((k) => `${k.replace('_', ' ').toLowerCase()}: ${c[k] ?? 0}`).join(' · ')}
          {c.PENDING ? ` · not yet in: ${c.PENDING}` : ''}
        </p>}
      </div>

      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>{['Employee', 'Department', 'Status', 'In', 'Out', 'Worked', ''].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {!data && <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400 loading-cell">Loading…</td></tr>}
            {data?.items.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">No employees found.</td></tr>}
            {data?.items.map((i) => (
              <tr key={i.employee.id} className="border-b border-slate-100 last:border-0">
                <td className="px-4 py-3"><p className="font-medium">{fullName(i.employee)}</p><p className="text-xs text-slate-400">{i.employee.employeeCode}</p></td>
                <td className="px-4 py-3 text-slate-500">{i.employee.department?.name ?? '—'}</td>
                <td className="px-4 py-3"><StatusPill status={i.status} />{i.missingCheckout && <span className="ml-2 text-xs text-amber-600">no checkout</span>}</td>
                <td className="px-4 py-3 tabular-nums">{hm(i.checkIn, data.timezone)}</td>
                <td className="px-4 py-3 tabular-nums">{hm(i.checkOut, data.timezone)}</td>
                <td className="px-4 py-3">{fmtMinutes(i.workedMinutes)}</td>
                <td className="px-4 py-3 text-right">
                  <button onClick={() => openEdit(i)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Record or correct"><Pencil size={15} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>{data?.total ?? 0} employees</span>
        <Pager page={page} pages={pages} onChange={setPage} />
      </div>

      {edit && (
        <Modal title={`Record attendance · ${fullName(edit.item.employee)}`} onClose={() => setEdit(null)}>
          <form onSubmit={save} className="space-y-4">
            {edit.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{edit.error}</p>}
            <p className="text-sm text-slate-500">{date} · times are in company timezone ({data.timezone})</p>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm"><span className="mb-1 block text-slate-600">Check-in</span><input type="time" value={edit.checkIn} onChange={(e) => setEdit({ ...edit, checkIn: e.target.value })} className={inputCls} /></label>
              <label className="block text-sm"><span className="mb-1 block text-slate-600">Check-out</span><input type="time" value={edit.checkOut} onChange={(e) => setEdit({ ...edit, checkOut: e.target.value })} className={inputCls} /></label>
            </div>
            <label className="block text-sm"><span className="mb-1 block text-slate-600">Status (when no times are given)</span>
              <select disabled={!!edit.checkIn} value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })} className={`${inputCls} disabled:bg-slate-50`}>
                {STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ').toLowerCase()}</option>)}
              </select>
            </label>
            <label className="block text-sm"><span className="mb-1 block text-slate-600">Reason *</span>
              <textarea required minLength={3} maxLength={200} rows={2} value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} className={inputCls} /></label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEdit(null)} className="btn btn-secondary">Cancel</button>
              <button disabled={busy} className="btn btn-primary">{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
