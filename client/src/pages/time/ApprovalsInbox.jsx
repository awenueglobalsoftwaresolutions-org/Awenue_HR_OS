import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, Inbox, CalendarDays, XCircle } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import Avatar from '../../components/ui/Avatar.jsx';
import { fmtDate, fullName, inputCls } from '../../lib/constants.js';

const hm = (iso) => (iso ? new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—');
const span = (a, b) => (a === b ? fmtDate(a) : `${fmtDate(a)} – ${fmtDate(b)}`);

// One inbox for everything waiting on a manager or HR: leave and attendance corrections together.
function toItem(kind, r, me) {
  const emp = r.employee;
  const own = emp.userId === me;
  if (kind === 'leave') {
    return { key: `leave-${r.id}`, id: r.id, kind, who: fullName(emp), code: emp.employeeCode, employeeId: emp.id, own,
      title: r.leaveType.name, when: span(r.startDate, r.endDate), detail: `${r.days} day${r.days === 1 ? '' : 's'}${r.halfDay ? ' · half day' : ''}`, reason: r.reason, at: r.createdAt };
  }
  return { key: `corr-${r.id}`, id: r.id, kind, who: fullName(emp), code: emp.employeeCode, employeeId: emp.id, own,
    title: 'Attendance correction', when: fmtDate(r.date), detail: `In ${hm(r.requestedCheckIn)} · Out ${hm(r.requestedCheckOut)}`, reason: r.reason, at: r.createdAt };
}

function RejectDialog({ item, onClose, onConfirm, busy }) {
  const [note, setNote] = useState('');
  return (
    <Modal title={`Reject · ${item.who}`} onClose={onClose} size="sm">
      <form onSubmit={(e) => { e.preventDefault(); onConfirm(note.trim()); }} className="space-y-4">
        <p className="text-sm text-slate-500">{item.title} · {item.when}. The employee is told why.</p>
        <textarea required minLength={3} maxLength={300} rows={3} value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="Reason for rejecting" data-autofocus />
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button><button disabled={busy} className="btn btn-danger">Reject</button></div>
      </form>
    </Modal>
  );
}

export default function ApprovalsInbox({ onCount }) {
  const { user, can } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [filter, setFilter] = useState('all');
  const [picked, setPicked] = useState(new Set());
  const [reject, setReject] = useState(null);
  const [busy, setBusy] = useState(false);
  const canLeave = can('leave.approve') || can('leave.manage');
  const canCorr = can('attendance.approve') || can('attendance.manage');

  const load = useCallback(async () => {
    try {
      const [l, c] = await Promise.all([
        canLeave ? api(`/leave/requests?scope=${can('leave.manage') ? 'all' : 'team'}&status=PENDING&limit=100`) : { items: [] },
        canCorr ? api(`/attendance/corrections?scope=${can('attendance.manage') ? 'all' : 'team'}&status=PENDING&limit=100`) : { items: [] },
      ]);
      const next = [...l.items.map((r) => toItem('leave', r, user.id)), ...c.items.map((r) => toItem('correction', r, user.id))]
        .sort((a, b) => new Date(a.at) - new Date(b.at));
      setItems(next); onCount?.(next.length);
    } catch (e) { toast.error(e.message); setItems([]); }
  }, [canLeave, canCorr]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const visible = useMemo(() => (items ?? []).filter((i) => filter === 'all' || i.kind === filter), [items, filter]);
  const selectable = visible.filter((i) => !i.own);
  const toggle = (k) => setPicked((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const all = selectable.length > 0 && selectable.every((i) => picked.has(i.key));

  const decide = async (item, approve, note) => {
    const path = item.kind === 'leave' ? `/leave/requests/${item.id}/${approve ? 'approve' : 'reject'}` : `/attendance/corrections/${item.id}/${approve ? 'approve' : 'reject'}`;
    await api(path, { method: 'POST', body: approve ? {} : { note } });
  };
  const runMany = async (list, approve, note) => {
    setBusy(true);
    const results = await Promise.allSettled(list.map((i) => decide(i, approve, note)));
    const failed = results.filter((r) => r.status === 'rejected');
    const ok = list.length - failed.length;
    if (ok) toast.success(`${ok} ${approve ? 'approved' : 'rejected'}`);
    if (failed.length) toast.error(`${failed.length} could not be processed: ${failed[0].reason?.message ?? 'please retry'}`);
    setPicked(new Set()); setBusy(false); setReject(null); load();
  };

  const counts = { all: items?.length ?? 0, leave: (items ?? []).filter((i) => i.kind === 'leave').length, correction: (items ?? []).filter((i) => i.kind === 'correction').length };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-lg bg-slate-100 p-1" role="tablist" aria-label="Request type">
          {[['all', 'All'], ['leave', 'Leave'], ['correction', 'Attendance']].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={filter === k} onClick={() => { setFilter(k); setPicked(new Set()); }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${filter === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{l} <span className="tabular-nums text-slate-400">{counts[k]}</span></button>
          ))}
        </div>
        {picked.size > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">{picked.size} selected</span>
            <button disabled={busy} onClick={() => runMany(selectable.filter((i) => picked.has(i.key)), true)} className="btn btn-success btn-sm"><CheckCircle2 size={13} /> Approve selected</button>
            <button disabled={busy} onClick={() => setReject({ bulk: true, list: selectable.filter((i) => picked.has(i.key)) })} className="btn btn-outline-danger btn-sm"><XCircle size={13} /> Reject selected</button>
          </div>
        )}
      </div>

      {items === null ? (
        <div className="space-y-2" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-200/60" />)}</div>
      ) : visible.length === 0 ? (
        <div className="card flex flex-col items-center px-6 py-14 text-center">
          <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600"><CheckCircle2 size={24} /></span>
          <p className="font-medium text-slate-800">You are all caught up</p>
          <p className="mt-1 text-sm text-slate-500">New leave and attendance requests from your team will appear here.</p>
        </div>
      ) : (
        <>
          <label className="flex items-center gap-2 px-1 text-xs text-slate-500">
            <input type="checkbox" checked={all} disabled={!selectable.length} onChange={(e) => setPicked(e.target.checked ? new Set(selectable.map((i) => i.key)) : new Set())} /> Select all you can decide
          </label>
          <ul className="space-y-2">
            {visible.map((i) => (
              <li key={i.key} className={`card flex flex-wrap items-center gap-4 p-4 transition-colors ${picked.has(i.key) ? 'border-brand-300 bg-brand-50/40' : ''}`}>
                <input type="checkbox" aria-label={`Select ${i.who}`} disabled={i.own} checked={picked.has(i.key)} onChange={() => toggle(i.key)} className="shrink-0" />
                <Avatar name={i.who} seed={i.code} employeeId={i.employeeId} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">{i.who}
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${i.kind === 'leave' ? 'bg-sky-50 text-sky-700' : 'bg-amber-50 text-amber-700'}`}>{i.kind === 'leave' ? <><CalendarDays size={10} className="mr-1 inline" />Leave</> : <><Clock size={10} className="mr-1 inline" />Attendance</>}</span>
                    {i.own && <span className="text-xs font-normal text-slate-400">(your own request)</span>}
                  </p>
                  <p className="text-sm text-slate-600">{i.title} · <span className="tabular-nums">{i.when}</span> · {i.detail}</p>
                  {i.reason && <p className="mt-1 text-xs italic text-slate-500">“{i.reason}”</p>}
                </div>
                {!i.own && (
                  <div className="flex shrink-0 gap-2">
                    <button disabled={busy} onClick={() => runMany([i], true)} className="btn btn-success btn-sm"><CheckCircle2 size={13} /> Approve</button>
                    <button disabled={busy} onClick={() => setReject({ bulk: false, list: [i] })} className="btn btn-outline-danger btn-sm">Reject</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {reject && (
        <RejectDialog item={reject.list[0]} busy={busy} onClose={() => setReject(null)}
          onConfirm={(note) => runMany(reject.list, false, note)} />
      )}
    </div>
  );
}
