import { useCallback, useEffect, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { api, tokenStore } from '../../lib/api.js';
import { useToast } from '../../components/ui/Toast.jsx';
import { fullName, inputCls } from '../../lib/constants.js';
import { monthISO } from '../../lib/dates.js';
import { fmtMinutes } from './shared.jsx';
import Pager from '../../components/ui/Pager.jsx';

const LIMIT = 20;
export default function ReportPanel() {
  const toast = useToast();
  const [month, setMonth] = useState(monthISO());
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);

  const load = useCallback(() => {
    const p = new URLSearchParams({ month, page, limit: LIMIT });
    if (q) p.set('q', q);
    api(`/attendance/report?${p}`).then(setData).catch((e) => toast.error(e.message));
  }, [month, page, q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPage(1); }, [month, q]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  // The CSV endpoint needs the bearer token, so download it with fetch and save the blob.
  const download = async () => {
    try {
      const res = await fetch(`/api/attendance/report.csv?month=${month}`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } });
      if (!res.ok) throw new Error('Export failed');
      const url = URL.createObjectURL(await res.blob());
      const a = Object.assign(document.createElement('a'), { href: url, download: `attendance-${month}.csv` });
      a.click(); URL.revokeObjectURL(url);
    } catch (e) { toast.error(e.message); }
  };
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <input type="month" value={month} max={monthISO()} onChange={(e) => setMonth(e.target.value)} className={`${inputCls} w-44`} />
        <div className="relative">
          <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search employee…" className={`${inputCls} w-64 pl-9`} />
        </div>
        <button onClick={download} className="btn btn-secondary ml-auto"><Download size={16} /> Export CSV (all employees)</button>
      </div>

      <div className="table-card">
        <table className="w-full whitespace-nowrap text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>{['Employee', 'Present', 'Half', 'Absent', 'Leave', 'Holiday', 'Week off', 'Worked', 'Missing out'].map((h) => <th key={h} className="px-3 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {!data && <tr><td colSpan={9} className="px-4 py-8 text-center text-slate-400 loading-cell">Loading…</td></tr>}
            {data?.items.length === 0 && <tr><td colSpan={9} className="px-4 py-8 text-center text-slate-400">No employees found.</td></tr>}
            {data?.items.map((i) => (
              <tr key={i.employee.id} className="border-b border-slate-100 last:border-0">
                <td className="px-3 py-2.5"><p className="font-medium">{fullName(i.employee)}</p><p className="text-xs text-slate-400">{i.employee.employeeCode}</p></td>
                <td className="px-3 py-2.5">{i.present}</td>
                <td className="px-3 py-2.5">{i.halfDay}</td>
                <td className={`px-3 py-2.5 ${i.absent ? 'font-medium text-red-600' : ''}`}>{i.absent}</td>
                <td className="px-3 py-2.5">{i.leave}</td>
                <td className="px-3 py-2.5">{i.holidays}</td>
                <td className="px-3 py-2.5">{i.weekOffs}</td>
                <td className="px-3 py-2.5">{fmtMinutes(i.workedMinutes)}</td>
                <td className={`px-3 py-2.5 ${i.missingCheckout ? 'text-amber-600' : ''}`}>{i.missingCheckout}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>{data?.total ?? 0} employees · {data?.standardHours ? `standard day ${data.standardHours}h` : ''}</span>
        <Pager page={page} pages={pages} onChange={setPage} />
      </div>
    </div>
  );
}
