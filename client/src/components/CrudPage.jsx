import { useCallback, useEffect, useState } from 'react';
import { FolderOpen, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { inputCls } from '../lib/constants.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from './ui/Toast.jsx';
import { ConfirmDialog, Modal } from './ui/Modal.jsx';
import Pager from './ui/Pager.jsx';
import EmptyState from './common/EmptyState.jsx';

const LIMIT = 15;

/**
 * Reusable list + create/edit/delete page.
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
  const [form, setForm] = useState(null);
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
  const hasFilters = Boolean(q || filterValue);

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-3 p-4">
        <div className="relative">
          <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-ink-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${title.toLowerCase()}…`} className={`${inputCls} w-64 !rounded-full !bg-ink-50 !py-1.5 !pl-10`} />
        </div>
        {filter && (
          <select value={filterValue} onChange={(e) => setFilterValue(e.target.value)} className={`${inputCls} w-52 !py-1.5`}>
            <option value="">{filter.label}</option>
            {filterOptions.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        )}
        {hasFilters && (
          <button type="button" onClick={() => { setQ(''); setFilterValue(''); }} className="text-xs font-medium text-brand-600 hover:text-brand-800">
            Clear filters
          </button>
        )}
        {canManage && (
          <button onClick={() => openForm(null)} className="btn btn-primary btn-sm ml-auto">
            <Plus className="h-4 w-4" /> Add {noun.toLowerCase()}
          </button>
        )}
      </div>

      <div className="table-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr>
                {columns.map((c) => <th key={c.label} className="px-3 py-2.5 font-semibold">{c.label}</th>)}
                {canManage && <th className="w-24 px-3 py-2.5" />}
              </tr>
            </thead>
            <tbody className={loading && data.items.length ? 'opacity-60' : ''}>
              {loading && !data.items.length && <tr><td colSpan={columns.length + 1} className="px-4 py-8 text-center text-ink-400 loading-cell">Loading…</td></tr>}
              {!loading && data.items.length === 0 && (
                <tr>
                  <td colSpan={columns.length + 1}>
                    <EmptyState
                      icon={FolderOpen}
                      title={`No ${title.toLowerCase()} found`}
                      description={hasFilters ? 'Try adjusting your search or filter criteria.' : `Create your first ${noun.toLowerCase()} to populate this directory.`}
                      action={canManage && !hasFilters ? <button onClick={() => openForm(null)} className="btn btn-primary btn-sm"><Plus className="h-4 w-4" /> Add {noun.toLowerCase()}</button> : null}
                    />
                  </td>
                </tr>
              )}
              {data.items.map((row) => (
                <tr key={row.id}>
                  {columns.map((c) => <td key={c.label} className="px-3 py-2.5 text-ink-700">{c.render(row)}</td>)}
                  {canManage && (
                    <td className="px-3 py-2.5">
                      <div className="flex justify-end gap-1">
                        <button onClick={() => openForm(row)} className="icon-btn h-8 w-8" aria-label="Edit" title="Edit"><Pencil size={15} /></button>
                        {allowDelete && <button onClick={() => setToDelete(row)} className="icon-btn h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700" aria-label="Delete" title="Delete"><Trash2 size={15} /></button>}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-ink-500">
        <span className="tabular-nums">{data.total} total</span>
        <Pager page={page} pages={pages} onChange={setPage} />
      </div>

      {form && (
        <Modal title={`${form.id ? 'Edit' : 'Add'} ${noun.toLowerCase()}`} onClose={() => setForm(null)}>
          <form onSubmit={submit} className="space-y-4">
            {form.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{form.error}</p>}
            {fields.map((f) => (
              <label key={f.name} className="block text-sm">
                {f.type !== 'checkbox' && <span className="label">{f.label}{f.required && ' *'}</span>}
                {f.type === 'checkbox' ? (
                  <span className="flex items-center gap-2 text-ink-700">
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
            <div className="flex justify-end gap-2 border-t border-ink-100 pt-4">
              <button type="button" onClick={() => setForm(null)} className="btn btn-ghost">Cancel</button>
              <button disabled={saving} className="btn btn-primary">{saving ? 'Saving…' : 'Save'}</button>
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
