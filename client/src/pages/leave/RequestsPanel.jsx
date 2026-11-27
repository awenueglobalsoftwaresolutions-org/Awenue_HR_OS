import { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { ConfirmDialog, Modal } from '../../components/ui/Modal.jsx';
import { RequestStatusBadge } from '../../components/ui/Badge.jsx';
import { fmtDate, fullName, inputCls } from '../../lib/constants.js';
import RequestDetails, { dates } from './RequestDetails.jsx';
import Pager from '../../components/ui/Pager.jsx';

const LIMIT = 15;

// scope: 'team' (direct reports, for managers) or 'all' (HR)
export default function RequestsPanel({ scope }) {
  const { user: me, can } = useAuth();
  const toast = useToast();
  const [data, setData] = useState({ items: [], total: 0 });
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ q: '', status: scope === 'team' ? 'PENDING' : '' });
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);
  const [decision, setDecision] = useState(null); // { req, action, note, error }
  const [toCancel, setToCancel] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ scope, page, limit: LIMIT });
      Object.entries(filters).forEach(([k, v]) => v && params.set(k, v));
      setData(await api(`/leave/requests?${params}`));
    } catch (e) { toast.error(e.message); } finally { setLoading(false); }
  }, [scope, page, filters]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPage(1); }, [filters]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const decide = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      await api(`/leave/requests/${decision.req.id}/${decision.action}`, { method: 'POST', body: { note: decision.note.trim() || undefined } });
      toast.success(decision.action === 'approve' ? 'Request approved' : 'Request rejected');
      setDecision(null); load();
    } catch (err) { setDecision((d) => ({ ...d, error: err.message })); } finally { setBusy(false); }
  };
  const cancel = async () => {
    setBusy(true);
    try { await api(`/leave/requests/${toCancel.id}/cancel`, { method: 'POST' }); toast.success('Leave cancelled'); setToCancel(null); load(); }
    catch (e) { toast.error(e.message); setToCancel(null); } finally { setBusy(false); }
  };

  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const pages = Math.max(1, Math.ceil(data.total / LIMIT));
  const btn = 'rounded-lg border border-slate-200 px-2.5 py-1 text-xs hover:bg-white';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={filters.q} onChange={set('q')} placeholder="Search employee name or ID…" className={`${inputCls} w-72 pl-9`} />
        </div>
        <select value={filters.status} onChange={set('status')} className={`${inputCls} w-40`}>
          <option value="">Any status</option>
          {['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'].map((s) => <option key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</option>)}
        </select>
      </div>

      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>{['Employee', 'Type', 'Dates', 'Days', 'Status', 'Applied', ''].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400 loading-cell">Loading…</td></tr>}
            {!loading && data.items.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">No leave requests found.</td></tr>}
            {!loading && data.items.map((r) => {
              const own = r.employee.userId === me.id;
              return (
                <tr key={r.id} onClick={() => setDetail(r.id)} className="cursor-pointer border-b border-slate-100 last:border-0 hover:bg-slate-50">
                  <td className="px-4 py-3"><p className="font-medium">{fullName(r.employee)}</p><p className="text-xs text-slate-400">{r.employee.employeeCode}</p></td>
                  <td className="px-4 py-3">{r.leaveType.name}</td>
                  <td className="px-4 py-3">{dates(r)}</td>
                  <td className="px-4 py-3">{r.days}</td>
                  <td className="px-4 py-3"><RequestStatusBadge status={r.status} /></td>
                  <td className="px-4 py-3 text-slate-500">{fmtDate(r.createdAt)}</td>
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <div className="flex justify-end gap-2">
                      {r.status === 'PENDING' && !own && <button onClick={() => setDecision({ req: r, action: 'approve', note: '', error: '' })} className={`${btn} text-green-700`}>Approve</button>}
                      {r.status === 'PENDING' && !own && <button onClick={() => setDecision({ req: r, action: 'reject', note: '', error: '' })} className={`${btn} text-red-600`}>Reject</button>}
                      {scope === 'all' && can('leave.manage') && ['PENDING', 'APPROVED'].includes(r.status) && <button onClick={() => setToCancel(r)} className={btn}>Cancel</button>}
                    </div>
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

      {detail && <RequestDetails id={detail} onClose={() => setDetail(null)} />}
      {decision && (
        <Modal title={decision.action === 'approve' ? 'Approve leave' : 'Reject leave'} onClose={() => setDecision(null)}>
          <form onSubmit={decide} className="space-y-4">
            {decision.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{decision.error}</p>}
            <p className="text-sm text-slate-600">{fullName(decision.req.employee)} · {decision.req.leaveType.name} · {dates(decision.req)} ({decision.req.days} day{decision.req.days === 1 ? '' : 's'})</p>
            <label className="block text-sm">
              <span className="mb-1 block text-slate-600">{decision.action === 'reject' ? 'Reason *' : 'Note (optional)'}</span>
              <textarea required={decision.action === 'reject'} minLength={decision.action === 'reject' ? 3 : undefined} rows={3} maxLength={500} value={decision.note}
                onChange={(e) => setDecision({ ...decision, note: e.target.value })} className={inputCls} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDecision(null)} className="btn btn-secondary">Back</button>
              <button disabled={busy} className={`rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-60 ${decision.action === 'approve' ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'}`}>
                {busy ? 'Saving…' : decision.action === 'approve' ? 'Approve' : 'Reject'}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {toCancel && <ConfirmDialog title="Cancel leave" confirmLabel="Cancel leave" busy={busy} onConfirm={cancel} onCancel={() => setToCancel(null)}
        message={`Cancel ${fullName(toCancel.employee)}'s ${toCancel.leaveType.name} (${dates(toCancel)})? The employee is notified${toCancel.status === 'APPROVED' ? ' and the days return to their balance' : ''}.`} />}
    </div>
  );
}
