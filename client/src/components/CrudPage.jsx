import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { inputCls } from '../lib/constants.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from './ui/Toast.jsx';
import { ConfirmDialog, Modal } from './ui/Modal.jsx';
import Pager from './ui/Pager.jsx';

const LIMIT = 15;

/**
 * Reusable list + create/edit/delete page.
 * config: { title, noun, endpoint, columns[{label, render(row)}], fields[{name,label,type,required,optionsFrom,optionLabel}],
 *           filter?{name,label,optionsFrom}, permission }
 */
export default function CrudPage({ title, noun, endpoint, columns, fields, filter, permission, allowDelete = true }) {
  const { can } = useAuth();
  const toast = useToast();
  const canManage = can(permission);

  const [data, setData] = useState({ items: [], total: 0 });
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [filterValue, setFilterValue] = useState('');
  const [filterOptions, setFilterOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);       // { id?, values, options, error }
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: LIMIT });
      if (q) params.set('q', q);
      if (filter && filterValue) params.set(filter.name, filterValue);
      setData(await api(`${endpoint}?${params}`));
    } catch (e) { toast.error(e.message); } finally { setLoading(false); }
  }, [endpoint, page, q, filter, filterValue]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useEffect(() => { setPage(1); }, [q, filterValue]);
  useEffect(() => {
    if (filter) api(`${filter.optionsFrom}?limit=200`).then((d) => setFilterOptions(d.items)).catch(() => {});
  }, [filter]);

  const loadOptions = async () => {
    const options = {};
    await Promise.all(fields.filter((f) => f.optionsFrom).map(async (f) => {
      options[f.name] = (await api(`${f.optionsFrom}?limit=200`)).items;
    }));
    return options;
  };

  const openForm = async (row) => {
    const values = {};
    fields.forEach((f) => {
      const blank = f.type === 'checkbox' ? false : '';
      values[f.name] = row ? (row[f.name] ?? blank) : (f.default ?? blank);
    });
    try { setForm({ id: row?.id, values, options: await loadOptions(), error: '' }); } catch (e) { toast.error(e.message); }
  };

  const submit = async (e) => {
    e.preventDefault();
    const body = {};
    for (const f of fields) {
      const v = form.values[f.name];
      if (f.type === 'checkbox') body[f.name] = Boolean(v);
      else if (f.type === 'number') body[f.name] = v === '' ? null : Number(v);
      else body[f.name] = typeof v === 'string' && v.trim() === '' ? (f.required ? '' : null) : v;
    }
    setSaving(true);
    try {
      await api(form.id ? `${endpoint}/${form.id}` : endpoint, { method: form.id ? 'PATCH' : 'POST', body });
      toast.success(`${noun} ${form.id ? 'updated' : 'created'}`);
      setForm(null); load();
    } catch (err) {
      const detail = err.details?.map((d) => `${d.path}: ${d.message}`).join('; ');
      setForm((f) => ({ ...f, error: detail || err.message }));
    } finally { setSaving(false); }
  };

  const confirmDelete = async () => {
    setSaving(true);
    try {
      await api(`${endpoint}/${toDelete.id}`, { method: 'DELETE' });
      toast.success(`${noun} deleted`);
      setToDelete(null);
      if (data.items.length === 1 && page > 1) setPage(page - 1); else load();
    } catch (err) { toast.error(err.message); setToDelete(null); } finally { setSaving(false); }
  };

  const pages = Math.max(1, Math.ceil(data.total / LIMIT));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${title.toLowerCase()}…`} className={`${inputCls} w-64 pl-9`} />
        </div>
        {filter && (
          <select value={filterValue} onChange={(e) => setFilterValue(e.target.value)} className={`${inputCls} w-56`}>
            <option value="">{filter.label}</option>
            {filterOptions.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        )}
        {canManage && (
          <button onClick={() => openForm(null)} className="btn btn-primary ml-auto">
            <Plus size={16} /> Add {noun.toLowerCase()}
          </button>
        )}
      </div>

      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              {columns.map((c) => <th key={c.label} className="px-4 py-3 font-medium">{c.label}</th>)}
              {canManage && <th className="w-24 px-4 py-3" />}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={columns.length + 1} className="px-4 py-8 text-center text-slate-400 loading-cell">Loading…</td></tr>}
            {!loading && data.items.length === 0 && (
              <tr><td colSpan={columns.length + 1} className="px-4 py-8 text-center text-slate-400">No {title.toLowerCase()} found.</td></tr>
            )}
            {!loading && data.items.map((row) => (
              <tr key={row.id} className="border-b border-slate-100 last:border-0">
                {columns.map((c) => <td key={c.label} className="px-4 py-3">{c.render(row)}</td>)}
                {canManage && (
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button onClick={() => openForm(row)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Edit"><Pencil size={15} /></button>
                      {allowDelete && <button onClick={() => setToDelete(row)} className="rounded p-1.5 text-red-500 hover:bg-red-50" aria-label="Delete"><Trash2 size={15} /></button>}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>{data.total} total</span>
        <Pager page={page} pages={pages} onChange={setPage} />
      </div>

      {form && (
        <Modal title={`${form.id ? 'Edit' : 'Add'} ${noun.toLowerCase()}`} onClose={() => setForm(null)}>
          <form onSubmit={submit} className="space-y-4">
            {form.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{form.error}</p>}
            {fields.map((f) => (
              <label key={f.name} className="block text-sm">
                {f.type !== 'checkbox' && <span className="mb-1 block text-slate-600">{f.label}{f.required && ' *'}</span>}
                {f.type === 'checkbox' ? (
                  <span className="flex items-center gap-2 text-slate-700">
                    <input type="checkbox" checked={!!form.values[f.name]} onChange={(e) => setForm({ ...form, values: { ...form.values, [f.name]: e.target.checked } })} />
                    {f.label}
                  </span>
                ) : f.type === 'select' ? (
                  <select value={form.values[f.name] ?? ''} required={f.required} className={inputCls}
                    onChange={(e) => setForm({ ...form, values: { ...form.values, [f.name]: e.target.value } })}>
                    <option value="">{f.required ? 'Select…' : 'None'}</option>
                    {(form.options[f.name] || []).filter((o) => o.id !== form.id).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                ) : (
                  <input type={f.type === 'number' ? 'number' : 'text'} min={f.type === 'number' ? 0 : undefined} step={f.step} required={f.required}
                    value={form.values[f.name] ?? ''} className={inputCls}
                    onChange={(e) => setForm({ ...form, values: { ...form.values, [f.name]: e.target.value } })} />
                )}
              </label>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setForm(null)} className="btn btn-secondary">Cancel</button>
              <button disabled={saving} className="btn btn-primary">
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {toDelete && (
        <ConfirmDialog title={`Delete ${noun.toLowerCase()}`} busy={saving} onConfirm={confirmDelete} onCancel={() => setToDelete(null)}
          message={`Delete "${toDelete.name || toDelete.title}"? This cannot be undone from the app.`} />
      )}
    </div>
  );
}
