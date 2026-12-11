import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import UnlinkedEmployeeNotice from '../../components/common/UnlinkedEmployeeNotice.jsx';
import { ConfirmDialog } from '../../components/ui/Modal.jsx';
import { RequestStatusBadge } from '../../components/ui/Badge.jsx';
import { fmtDate } from '../../lib/constants.js';
import ApplyModal from './ApplyModal.jsx';
import RequestDetails, { dates } from './RequestDetails.jsx';

export default function MyLeave() {
  const { user } = useAuth();
  const toast = useToast();
  const [bal, setBal] = useState(null);
  const [reqs, setReqs] = useState(null);
  const [error, setError] = useState('');
  const [apply, setApply] = useState(false);
  const [detail, setDetail] = useState(null);
  const [toCancel, setToCancel] = useState(null);
  const [busy, setBusy] = useState(false);

  const linked = !!user?.employeeId;
  const load = useCallback(async () => {
    if (!linked) return;
    try {
      const [b, r] = await Promise.all([api('/leave/my-balances'), api('/leave/requests?scope=mine&limit=50')]);
      setBal(b); setReqs(r.items); setError('');
    } catch (e) { setError(e.message); }
  }, [linked]);
  useEffect(() => { load(); }, [load]);

  const cancel = async () => {
    setBusy(true);
    try { await api(`/leave/requests/${toCancel.id}/cancel`, { method: 'POST' }); toast.success('Leave cancelled'); setToCancel(null); load(); }
    catch (e) { toast.error(e.message); setToCancel(null); } finally { setBusy(false); }
  };

  if (!linked) return <UnlinkedEmployeeNotice feature="leave requests and balances" />;
  if (error) return <p className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600">{error}</p>;
  if (!bal || !reqs) return <p className="loading">Loading…</p>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Leave year {bal.yearLabel}</p>
        <button onClick={() => setApply(true)} className="btn btn-primary"><Plus size={16} /> Apply for leave</button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {bal.balances.map((b) => (
          <div key={b.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-sm text-slate-500">{b.name}</p>
            {b.isPaid ? <p className="mt-1 text-3xl font-semibold">{b.remaining}<span className="ml-1 text-sm font-normal text-slate-400">days left</span></p>
              : <p className="mt-1 text-lg font-semibold text-slate-600">Unlimited <span className="text-sm font-normal text-slate-400">(unpaid)</span></p>}
            <p className="mt-2 text-xs text-slate-400">{b.allocated} allocated · {b.used} used{b.pending > 0 && ` · ${b.pending} pending`}</p>
          </div>
        ))}
        {bal.balances.length === 0 && <p className="text-sm text-slate-400">No leave types have been set up yet.</p>}
      </div>

      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>{['Type', 'Dates', 'Days', 'Status', 'Applied', ''].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {reqs.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">You have not applied for any leave yet.</td></tr>}
            {reqs.map((r) => (
              <tr key={r.id} onClick={() => setDetail(r.id)} className="cursor-pointer border-b border-slate-100 last:border-0 hover:bg-slate-50">
                <td className="px-4 py-3">{r.leaveType.name}</td>
                <td className="px-4 py-3">{dates(r)}</td>
                <td className="px-4 py-3">{r.days}</td>
                <td className="px-4 py-3"><RequestStatusBadge status={r.status} /></td>
                <td className="px-4 py-3 text-slate-500">{fmtDate(r.createdAt)}</td>
                <td className="px-4 py-3 text-right">
                  {['PENDING', 'APPROVED'].includes(r.status) && (
                    <button onClick={(e) => { e.stopPropagation(); setToCancel(r); }} className="btn btn-secondary btn-sm">Cancel</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {apply && <ApplyModal balances={bal.balances} onClose={() => setApply(false)} onDone={() => { setApply(false); load(); }} />}
      {detail && <RequestDetails id={detail} onClose={() => setDetail(null)} />}
      {toCancel && <ConfirmDialog title="Cancel leave" confirmLabel="Cancel leave" busy={busy} onConfirm={cancel} onCancel={() => setToCancel(null)}
        message={`Cancel your ${toCancel.leaveType.name} request for ${dates(toCancel)}?${toCancel.status === 'APPROVED' ? ' The days will be returned to your balance.' : ''}`} />}
    </div>
  );
}
