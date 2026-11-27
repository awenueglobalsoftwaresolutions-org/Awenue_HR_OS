import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { Modal } from '../../components/ui/Modal.jsx';
import { RequestStatusBadge } from '../../components/ui/Badge.jsx';
import { fmtDate, fullName } from '../../lib/constants.js';

export const dates = (r) => (r.startDate === r.endDate || fmtDate(r.startDate) === fmtDate(r.endDate) ? fmtDate(r.startDate) : `${fmtDate(r.startDate)} – ${fmtDate(r.endDate)}`);
const ACTION = { PENDING: 'Submitted', APPROVED: 'Approved', REJECTED: 'Rejected', CANCELLED: 'Cancelled' };

export default function RequestDetails({ id, onClose }) {
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api(`/leave/requests/${id}`).then(setR).catch((e) => setError(e.message)); }, [id]);

  return (
    <Modal title="Leave request" onClose={onClose}>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!r && !error && <p className="loading">Loading…</p>}
      {r && (
        <div className="space-y-4 text-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-medium">{fullName(r.employee)}</p>
              <p className="text-xs text-slate-400">{r.employee.employeeCode}{r.employee.department && ` · ${r.employee.department.name}`}</p>
            </div>
            <RequestStatusBadge status={r.status} />
          </div>
          <dl className="space-y-1">
            <div className="flex justify-between"><dt className="text-slate-500">Type</dt><dd className="font-medium">{r.leaveType.name}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Dates</dt><dd className="font-medium">{dates(r)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Days</dt><dd className="font-medium">{r.days}{r.halfDay && ' (half day)'}</dd></div>
            {r.reason && <div className="flex justify-between gap-4"><dt className="text-slate-500">Reason</dt><dd className="text-right">{r.reason}</dd></div>}
          </dl>
          <div>
            <p className="mb-2 font-medium">History</p>
            <ol className="space-y-2 border-l border-slate-200 pl-4">
              {r.history.map((h) => (
                <li key={h.id}>
                  <p><span className="font-medium">{ACTION[h.action]}</span> by {h.actor}</p>
                  <p className="text-xs text-slate-400">{new Date(h.createdAt).toLocaleString()}</p>
                  {h.note && h.action !== 'PENDING' && <p className="text-xs text-slate-600">“{h.note}”</p>}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </Modal>
  );
}
