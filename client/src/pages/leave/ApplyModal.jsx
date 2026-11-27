import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useToast } from '../../components/ui/Toast.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { inputCls } from '../../lib/constants.js';

export default function ApplyModal({ balances, onClose, onDone }) {
  const toast = useToast();
  const [types, setTypes] = useState([]);
  const [v, setV] = useState({ leaveTypeId: '', startDate: '', endDate: '', halfDay: false, reason: '' });
  const [calc, setCalc] = useState(null); // { days } | { error }
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { api('/leave/types?active=true&limit=200').then((d) => setTypes(d.items)).catch((e) => setError(e.message)); }, []);

  const sameDay = v.startDate && v.startDate === v.endDate;
  useEffect(() => {
    if (!v.startDate || !v.endDate) { setCalc(null); return undefined; }
    const t = setTimeout(() => {
      const q = new URLSearchParams({ startDate: v.startDate, endDate: v.endDate, halfDay: String(v.halfDay && sameDay) });
      api(`/leave/calculate?${q}`).then(setCalc).catch((e) => setCalc({ error: e.message }));
    }, 250);
    return () => clearTimeout(t);
  }, [v.startDate, v.endDate, v.halfDay, sameDay]);

  const set = (k) => (e) => setV((s) => ({ ...s, [k]: e.target.value }));
  const setStart = (e) => setV((s) => ({ ...s, startDate: e.target.value, endDate: !s.endDate || s.endDate < e.target.value ? e.target.value : s.endDate }));
  const bal = balances.find((b) => b.leaveTypeId === v.leaveTypeId);

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await api('/leave/requests', { method: 'POST', body: { leaveTypeId: v.leaveTypeId, startDate: v.startDate, endDate: v.endDate, halfDay: v.halfDay && sameDay, reason: v.reason.trim() || null } });
      toast.success('Leave request submitted');
      onDone();
    } catch (err) { setError(err.details?.map((d) => d.message).join('; ') || err.message); } finally { setBusy(false); }
  };

  return (
    <Modal title="Apply for leave" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <label className="block text-sm">
          <span className="mb-1 block text-slate-600">Leave type *</span>
          <select required value={v.leaveTypeId} onChange={set('leaveTypeId')} className={inputCls}>
            <option value="">Select…</option>
            {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          {bal && <span className="mt-1 block text-xs text-slate-400">{bal.isPaid ? `${bal.remaining} day(s) available` : 'Unpaid leave, not limited by balance'}</span>}
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm"><span className="mb-1 block text-slate-600">From *</span><input required type="date" value={v.startDate} onChange={setStart} className={inputCls} /></label>
          <label className="block text-sm"><span className="mb-1 block text-slate-600">To *</span><input required type="date" min={v.startDate} value={v.endDate} onChange={set('endDate')} className={inputCls} /></label>
        </div>
        <label className={`flex items-center gap-2 text-sm ${sameDay ? '' : 'text-slate-300'}`}>
          <input type="checkbox" disabled={!sameDay} checked={v.halfDay && sameDay} onChange={(e) => setV((s) => ({ ...s, halfDay: e.target.checked }))} /> Half day
        </label>
        {calc && (calc.error
          ? <p className="text-sm text-red-600">{calc.error}</p>
          : <p className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700">{calc.days} working day{calc.days === 1 ? '' : 's'} (weekends and holidays excluded)</p>)}
        <label className="block text-sm"><span className="mb-1 block text-slate-600">Reason</span><textarea rows={2} maxLength={500} value={v.reason} onChange={set('reason')} className={inputCls} /></label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button disabled={busy || !!calc?.error} className="btn btn-primary">{busy ? 'Submitting…' : 'Submit'}</button>
        </div>
      </form>
    </Modal>
  );
}
