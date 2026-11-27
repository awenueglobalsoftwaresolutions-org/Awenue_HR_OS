import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, LogIn, LogOut } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useToast } from '../../components/ui/Toast.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { inputCls } from '../../lib/constants.js';
import { monthISO, todayISO } from '../../lib/dates.js';
import { StatusPill, hm, fmtMinutes } from './shared.jsx';

const monthOf = (d) => d.toISOString().slice(0, 7);
const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); return monthOf(new Date(Date.UTC(y, mo - 1 + n, 1))); };
const todayKey = todayISO;

function CorrectionModal({ date, onClose, onDone }) {
  const toast = useToast();
  const [v, setV] = useState({ requestedCheckIn: '09:00', requestedCheckOut: '18:00', reason: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await api('/attendance/corrections', { method: 'POST', body: { date, requestedCheckIn: v.requestedCheckIn || null, requestedCheckOut: v.requestedCheckOut || null, reason: v.reason.trim() } });
      toast.success('Correction sent to your manager'); onDone();
    } catch (err) { setError(err.details?.map((d) => d.message).join('; ') || err.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={`Request correction · ${date}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm"><span className="mb-1 block text-slate-600">Check-in</span><input type="time" value={v.requestedCheckIn} onChange={(e) => setV({ ...v, requestedCheckIn: e.target.value })} className={inputCls} /></label>
          <label className="block text-sm"><span className="mb-1 block text-slate-600">Check-out</span><input type="time" value={v.requestedCheckOut} onChange={(e) => setV({ ...v, requestedCheckOut: e.target.value })} className={inputCls} /></label>
        </div>
        <label className="block text-sm"><span className="mb-1 block text-slate-600">Reason *</span>
          <textarea required minLength={5} maxLength={500} rows={3} value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} className={inputCls} /></label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button disabled={busy} className="btn btn-primary">{busy ? 'Sending…' : 'Send request'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function MyAttendance() {
  const toast = useToast();
  const [today, setToday] = useState(null);
  const [month, setMonth] = useState(monthISO());
  const [data, setData] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [correct, setCorrect] = useState(null);
  const [, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 30000); return () => clearInterval(t); }, []); // keeps the clock current

  const loadToday = useCallback(() => api('/attendance/today').then(setToday).catch((e) => toast.error(e.message)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const loadMonth = useCallback(() => api(`/attendance/my-month?month=${month}`).then(setData).catch((e) => toast.error(e.message)), [month]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadToday(); }, [loadToday]);
  useEffect(() => { loadMonth(); }, [loadMonth]);

  const punch = async (kind) => {
    setBusy(true);
    try {
      await api(`/attendance/${kind}`, { method: 'POST', body: note.trim() ? { note: note.trim() } : {} });
      toast.success(kind === 'check-in' ? 'Checked in' : 'Checked out'); setNote(''); loadToday(); loadMonth();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  const rec = today?.record;
  const checkedIn = !!rec?.checkIn && !rec?.checkOut;
  const done = !!rec?.checkIn && !!rec?.checkOut;
  const now = new Date();
  const fmtNow = now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', timeZone: today?.timezone });
  const pastDays = (data?.days ?? []).filter((d) => d.date < todayKey() && d.status && d.status !== 'WEEKEND' && d.status !== 'HOLIDAY');

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center">
          <p className="text-sm text-slate-500">{now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone: today?.timezone })}</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">{fmtNow}</p>
          <p className="mt-1 text-xs text-slate-400">Times shown in company timezone: {today?.timezone ?? '…'}</p>
          <div className="mt-5 space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Check-in</span><span className="font-medium">{hm(rec?.checkIn, today?.timezone)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Check-out</span><span className="font-medium">{hm(rec?.checkOut, today?.timezone)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Worked</span><span className="font-medium">{fmtMinutes(rec?.workedMinutes)}</span></div>
          </div>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Optional note (e.g. WFH)" className={`${inputCls} mt-5`} disabled={done} />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button disabled={busy || !!rec?.checkIn} onClick={() => punch('check-in')} className="btn btn-success justify-center"><LogIn size={16} /> Check in</button>
            <button disabled={busy || !checkedIn} onClick={() => punch('check-out')} className="flex items-center justify-center gap-2 rounded-lg bg-slate-800 py-2.5 text-sm font-medium text-white hover:bg-slate-900 disabled:opacity-40"><LogOut size={16} /> Check out</button>
          </div>
          {done && <p className="mt-3 text-xs text-slate-500">You are done for today.</p>}
          {today && rec?.source === 'HR_MANUAL' && <p className="mt-3 text-xs text-slate-500">Today was recorded by HR.</p>}
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button onClick={() => setMonth(shiftMonth(month, -1))} className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50" aria-label="Previous month"><ChevronLeft size={16} /></button>
              <span className="w-36 text-center font-medium">{new Date(`${month}-01T00:00:00Z`).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })}</span>
              <button onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= monthISO()} className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 disabled:opacity-40" aria-label="Next month"><ChevronRight size={16} /></button>
            </div>
          </div>

          {data && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[['Present', data.summary.present], ['Half days', data.summary.halfDay], ['Absent', data.summary.absent], ['Leave', data.summary.leave],
                ['Worked', fmtMinutes(data.summary.workedMinutes)], ['Missing checkout', data.summary.missingCheckout]].map(([l, v]) => (
                <div key={l} className="rounded-xl border border-slate-200 bg-white p-3">
                  <p className="text-xs text-slate-500">{l}</p><p className="text-lg font-semibold">{v}</p>
                </div>
              ))}
            </div>
          )}

          <div className="table-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>{['Date', 'Status', 'In', 'Out', 'Worked', ''].map((h) => <th key={h} className="px-4 py-2.5 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {!data && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400 loading-cell">Loading…</td></tr>}
                {data?.days.map((d) => {
                  const weekend = d.status === 'WEEKEND' || d.status === 'HOLIDAY';
                  return (
                    <tr key={d.date} className={`border-b border-slate-100 last:border-0 ${weekend ? 'bg-slate-50/60 text-slate-400' : ''}`}>
                      <td className="px-4 py-2">{new Date(`${d.date}T00:00:00Z`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}</td>
                      <td className="px-4 py-2"><StatusPill status={d.status} /></td>
                      <td className="px-4 py-2 tabular-nums">{hm(d.checkIn, data.timezone)}</td>
                      <td className="px-4 py-2 tabular-nums">{hm(d.checkOut, data.timezone)}</td>
                      <td className="px-4 py-2">{fmtMinutes(d.workedMinutes)}</td>
                      <td className="px-4 py-2 text-right">
                        {d.date < todayKey() && !weekend && d.status && (
                          <button onClick={() => setCorrect(d.date)} className="btn btn-secondary btn-sm">Request correction</button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {data && pastDays.length === 0 && <p className="text-xs text-slate-400">No recorded working days yet this month.</p>}
        </div>
      </div>

      {correct && <CorrectionModal date={correct} onClose={() => setCorrect(null)} onDone={() => { setCorrect(null); loadMonth(); }} />}
    </div>
  );
}
