import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { ConfirmDialog, Modal } from '../../components/ui/Modal.jsx';
import { fmtDate, inputCls } from '../../lib/constants.js';

const weekday = (d) => new Date(d).toLocaleDateString(undefined, { weekday: 'long', timeZone: 'UTC' });

export default function HolidaysPanel() {
  const { can } = useAuth();
  const toast = useToast();
  const canManage = can('leave.manage');
  const [year, setYear] = useState(new Date().getFullYear());
  const [items, setItems] = useState(null);
  const [form, setForm] = useState(null); // { id?, name, date, isOptional, error }
  const [toDelete, setToDelete] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api(`/leave/holidays?year=${year}`).then(setItems).catch((e) => toast.error(e.message)), [year]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setItems(null); load(); }, [load]);

  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    const body = { name: form.name.trim(), date: form.date, isOptional: form.isOptional };
    try {
      await api(form.id ? `/leave/holidays/${form.id}` : '/leave/holidays', { method: form.id ? 'PATCH' : 'POST', body });
      toast.success(form.id ? 'Holiday updated' : 'Holiday added'); setForm(null); load();
    } catch (err) { setForm((f) => ({ ...f, error: err.details?.map((d) => `${d.path}: ${d.message}`).join('; ') || err.message })); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { await api(`/leave/holidays/${toDelete.id}`, { method: 'DELETE' }); toast.success('Holiday deleted'); load(); }
    catch (err) { toast.error(err.message); } finally { setBusy(false); setToDelete(null); }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button onClick={() => setYear(year - 1)} className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50" aria-label="Previous year"><ChevronLeft size={16} /></button>
          <span className="w-16 text-center font-medium">{year}</span>
          <button onClick={() => setYear(year + 1)} className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50" aria-label="Next year"><ChevronRight size={16} /></button>
        </div>
        {canManage && (
          <button onClick={() => setForm({ name: '', date: `${year}-01-01`, isOptional: false, error: '' })} className="btn btn-primary"><Plus size={16} /> Add holiday</button>
        )}
      </div>

      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500"><tr>{['Date', 'Day', 'Holiday', 'Type', ''].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {!items && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400 loading-cell">Loading…</td></tr>}
            {items?.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">No holidays added for {year}.</td></tr>}
            {items?.map((h) => (
              <tr key={h.id} className="border-b border-slate-100 last:border-0">
                <td className="px-4 py-3">{fmtDate(h.date)}</td>
                <td className="px-4 py-3 text-slate-500">{weekday(h.date)}</td>
                <td className="px-4 py-3 font-medium">{h.name}</td>
                <td className="px-4 py-3 text-slate-500">{h.isOptional ? 'Optional' : 'Public holiday'}</td>
                <td className="px-4 py-3">
                  {canManage && (
                    <div className="flex justify-end gap-1">
                      <button onClick={() => setForm({ id: h.id, name: h.name, date: h.date.slice(0, 10), isOptional: h.isOptional, error: '' })} className="rounded p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Edit"><Pencil size={15} /></button>
                      <button onClick={() => setToDelete(h)} className="rounded p-1.5 text-red-500 hover:bg-red-50" aria-label="Delete"><Trash2 size={15} /></button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-400">Public holidays are not counted as leave days. Optional holidays are counted as normal working days. Changes apply to new requests only.</p>

      {form && (
        <Modal title={form.id ? 'Edit holiday' : 'Add holiday'} onClose={() => setForm(null)}>
          <form onSubmit={save} className="space-y-4">
            {form.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{form.error}</p>}
            <label className="block text-sm"><span className="mb-1 block text-slate-600">Name *</span><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} /></label>
            <label className="block text-sm"><span className="mb-1 block text-slate-600">Date *</span><input required type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} /></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isOptional} onChange={(e) => setForm({ ...form, isOptional: e.target.checked })} /> Optional holiday</label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setForm(null)} className="btn btn-secondary">Cancel</button>
              <button disabled={busy} className="btn btn-primary">{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}
      {toDelete && <ConfirmDialog title="Delete holiday" busy={busy} message={`Delete "${toDelete.name}" (${fmtDate(toDelete.date)})?`} onConfirm={remove} onCancel={() => setToDelete(null)} />}
    </div>
  );
}
