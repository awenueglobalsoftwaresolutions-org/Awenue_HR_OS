import { useCallback, useEffect, useState } from 'react';
import { Pencil, Search } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useToast } from '../../components/ui/Toast.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { fullName, inputCls } from '../../lib/constants.js';
import Pager from '../../components/ui/Pager.jsx';

const LIMIT = 15;

export default function BalancesPanel() {
  const toast = useToast();
  const [data, setData] = useState({ items: [], total: 0 });
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState(null); // { employee, balance, value, error }
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setData(await api(`/leave/balances?page=${page}&limit=${LIMIT}${q ? `&q=${encodeURIComponent(q)}` : ''}`)); } catch (e) { toast.error(e.message); } finally { setLoading(false); }
  }, [page, q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPage(1); }, [q]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      await api(`/leave/balances/${edit.balance.id}`, { method: 'PATCH', body: { allocated: Number(edit.value) } });
      toast.success('Allocation updated'); setEdit(null); load();
    } catch (err) { setEdit((s) => ({ ...s, error: err.details?.map((d) => d.message).join('; ') || err.message })); } finally { setBusy(false); }
  };
  const pages = Math.max(1, Math.ceil(data.total / LIMIT));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search employee…" className={`${inputCls} w-72 pl-9`} />
        </div>
        {data.yearLabel && <p className="text-sm text-slate-500">Leave year {data.yearLabel}</p>}
      </div>

      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3 font-medium">Employee</th><th className="px-4 py-3 font-medium">Balances (used / allocated)</th></tr></thead>
          <tbody>
            {loading && <tr><td colSpan={2} className="px-4 py-8 text-center text-slate-400 loading-cell">Loading…</td></tr>}
            {!loading && data.items.length === 0 && <tr><td colSpan={2} className="px-4 py-8 text-center text-slate-400">No employees found.</td></tr>}
            {!loading && data.items.map((i) => (
              <tr key={i.employee.id} className="border-b border-slate-100 last:border-0">
                <td className="px-4 py-3"><p className="font-medium">{fullName(i.employee)}</p><p className="text-xs text-slate-400">{i.employee.employeeCode}</p></td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-2">
                    {i.balances.map((b) => (
                      <button key={b.id} onClick={() => setEdit({ employee: i.employee, balance: b, value: String(b.allocated), error: '' })}
                        className="btn btn-secondary btn-sm" title="Adjust allocation">
                        <span className="font-medium">{b.code}</span>{b.used} / {b.allocated}<Pencil size={11} className="text-slate-400" />
                      </button>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>{data.total} employees</span>
        <Pager page={page} pages={pages} onChange={setPage} />
      </div>

      {edit && (
        <Modal title="Adjust allocation" onClose={() => setEdit(null)}>
          <form onSubmit={save} className="space-y-4">
            {edit.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{edit.error}</p>}
            <p className="text-sm text-slate-600">{fullName(edit.employee)} · {edit.balance.name} ({edit.balance.used} day(s) used)</p>
            <label className="block text-sm"><span className="mb-1 block text-slate-600">Days allocated for this leave year</span>
              <input required type="number" min="0" max="365" step="0.5" value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })} className={inputCls} /></label>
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
