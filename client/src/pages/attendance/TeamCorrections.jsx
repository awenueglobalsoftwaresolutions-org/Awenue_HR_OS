import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { RequestStatusBadge } from '../../components/ui/Badge.jsx';
import { fmtDate, fullName, inputCls } from '../../lib/constants.js';
import { hm } from './shared.jsx';
import Pager from '../../components/ui/Pager.jsx';

const LIMIT = 15;
export default function TeamCorrections({ scope = 'team' }) {
  const { user: me } = useAuth();
  const toast = useToast();
  const [data, setData] = useState({ items: [], total: 0 });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('PENDING');
  const [decision, setDecision] = useState(null); // { c, approve, note, error }
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api(`/attendance/corrections?scope=${scope}&status=${status}&page=${page}&limit=${LIMIT}`).then(setData).catch((e) => toast.error(e.message)), [scope, status, page]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [status]);

  const decide = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      await api(`/attendance/corrections/${decision.c.id}/${decision.approve ? 'approve' : 'reject'}`, { method: 'POST', body: { note: decision.note.trim() || undefined } });
      toast.success(decision.approve ? 'Correction approved' : 'Correction rejected'); setDecision(null); load();
    } catch (err) { setDecision((d) => ({ ...d, error: err.message })); } finally { setBusy(false); }
  };
  const pages = Math.max(1, Math.ceil(data.total / LIMIT));

  return (
    <div className="space-y-4">
      <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${inputCls} w-44`}>
        {['PENDING', 'APPROVED', 'REJECTED'].map((s) => <option key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</option>)}
      </select>
      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>{['Employee', 'Date', 'Requested in / out', 'Reason', 'Status', ''].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {data.items.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">No corrections.</td></tr>}
            {data.items.map((c) => {
              const own = c.employee.userId === me.id;
              return (
                <tr key={c.id} className="border-b border-slate-100 last:border-0">
                  <td className="px-4 py-3"><p className="font-medium">{fullName(c.employee)}</p><p className="text-xs text-slate-400">{c.employee.employeeCode}</p></td>
                  <td className="px-4 py-3">{fmtDate(c.date)}</td>
                  <td className="px-4 py-3 tabular-nums">{hm(c.requestedCheckIn)} / {hm(c.requestedCheckOut)}</td>
                  <td className="max-w-xs px-4 py-3 text-slate-600">{c.reason}</td>
                  <td className="px-4 py-3"><RequestStatusBadge status={c.status} /></td>
                  <td className="px-4 py-3 text-right">
                    {c.status === 'PENDING' && !own && (
                      <div className="flex justify-end gap-2">
                        <button onClick={() => setDecision({ c, approve: true, note: '', error: '' })} className="btn btn-secondary btn-sm text-green-700">Approve</button>
                        <button onClick={() => setDecision({ c, approve: false, note: '', error: '' })} className="btn btn-secondary btn-sm">Reject</button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>{data.total} total</span>
        <Pager page={page} pages={pages} onChange={setPage} />
      </div>

      {decision && (
        <Modal title={decision.approve ? 'Approve correction' : 'Reject correction'} onClose={() => setDecision(null)}>
          <form onSubmit={decide} className="space-y-4">
            {decision.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{decision.error}</p>}
            <p className="text-sm text-slate-600">{fullName(decision.c.employee)} · {fmtDate(decision.c.date)} · {hm(decision.c.requestedCheckIn)} to {hm(decision.c.requestedCheckOut)}</p>
            <p className="text-sm italic text-slate-500">“{decision.c.reason}”</p>
            <label className="block text-sm"><span className="mb-1 block text-slate-600">{decision.approve ? 'Note (optional)' : 'Reason *'}</span>
              <textarea required={!decision.approve} minLength={decision.approve ? undefined : 3} rows={2} maxLength={300} value={decision.note}
                onChange={(e) => setDecision({ ...decision, note: e.target.value })} className={inputCls} /></label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDecision(null)} className="btn btn-secondary">Back</button>
              <button disabled={busy} className={`rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-60 ${decision.approve ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'}`}>{busy ? 'Saving…' : decision.approve ? 'Approve' : 'Reject'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
