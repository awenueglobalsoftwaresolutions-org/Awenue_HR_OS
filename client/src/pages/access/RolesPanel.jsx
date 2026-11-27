import { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useToast } from '../../components/ui/Toast.jsx';
import { ConfirmDialog } from '../../components/ui/Modal.jsx';
import { inputCls } from '../../lib/constants.js';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export default function RolesPanel() {
  const toast = useToast();
  const [roles, setRoles] = useState([]);
  const [perms, setPerms] = useState([]);
  const [sel, setSel] = useState(null);        // role id or 'new'
  const [draft, setDraft] = useState(null);    // { name, description, permissions[] }
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const loadRoles = useCallback(() => api('/access/roles').then(setRoles), []);
  useEffect(() => {
    Promise.all([loadRoles(), api('/access/permissions').then(setPerms)]).catch((e) => toast.error(e.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(() => {
    const g = {};
    perms.forEach((p) => { (g[p.split('.')[0]] ||= []).push(p); });
    return g;
  }, [perms]);

  const role = roles.find((r) => r.id === sel);
  const readOnlyAll = role?.locked;
  const lockName = role?.isSystem;

  const open = (r) => { setSel(r.id); setDraft({ name: r.name, description: r.description || '', permissions: r.permissions }); setError(''); };
  const openNew = () => { setSel('new'); setDraft({ name: '', description: '', permissions: [] }); setError(''); };
  const toggle = (p) => setDraft((d) => ({ ...d, permissions: d.permissions.includes(p) ? d.permissions.filter((x) => x !== p) : [...d.permissions, p] }));
  const toggleGroup = (keys) => setDraft((d) => {
    const all = keys.every((k) => d.permissions.includes(k));
    return { ...d, permissions: all ? d.permissions.filter((p) => !keys.includes(p)) : [...new Set([...d.permissions, ...keys])] };
  });

  const save = async (e) => {
    e.preventDefault(); setSaving(true); setError('');
    const body = { name: draft.name.trim(), description: draft.description.trim() || null, permissions: draft.permissions };
    try {
      const saved = await api(sel === 'new' ? '/access/roles' : `/access/roles/${sel}`, { method: sel === 'new' ? 'POST' : 'PATCH', body });
      toast.success(sel === 'new' ? 'Role created' : 'Role updated');
      await loadRoles(); setSel(saved.id); setDraft({ name: saved.name, description: saved.description || '', permissions: saved.permissions });
    } catch (err) { setError(err.details?.map((d) => `${d.path}: ${d.message}`).join('; ') || err.message); } finally { setSaving(false); }
  };

  const remove = async () => {
    setSaving(true);
    try { await api(`/access/roles/${sel}`, { method: 'DELETE' }); toast.success('Role deleted'); setSel(null); setDraft(null); await loadRoles(); }
    catch (err) { toast.error(err.message); } finally { setSaving(false); setConfirm(false); }
  };

  return (
    <div className="grid gap-6 md:grid-cols-[260px_1fr]">
      <div className="space-y-2">
        <button onClick={openNew} className="btn btn-primary w-full justify-center"><Plus size={16} /> New role</button>
        <ul className="rounded-xl border border-slate-200 bg-white p-1">
          {roles.map((r) => (
            <li key={r.id}>
              <button onClick={() => open(r)} className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${sel === r.id ? 'bg-brand-50 font-medium text-brand-700' : 'hover:bg-slate-50'}`}>
                <span className="flex items-center gap-2">{r.locked && <Lock size={13} />}{r.name}</span>
                <span className="text-xs text-slate-400">{r.userCount} user{r.userCount === 1 ? '' : 's'}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {!draft ? (
        <p className="text-sm text-slate-400">Select a role to view or edit its permissions, or create a new one.</p>
      ) : (
        <form onSubmit={save} className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          {readOnlyAll && <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">Super Admin always has every permission and cannot be changed.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm"><span className="mb-1 block text-slate-600">Name *</span>
              <input required disabled={lockName} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={`${inputCls} disabled:bg-slate-50`} /></label>
            <label className="block text-sm"><span className="mb-1 block text-slate-600">Description</span>
              <input disabled={readOnlyAll} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} className={`${inputCls} disabled:bg-slate-50`} /></label>
          </div>

          <div className="space-y-4">
            {Object.entries(groups).map(([g, keys]) => (
              <fieldset key={g} className="rounded-lg border border-slate-200 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <legend className="px-1 text-sm font-medium">{cap(g)}</legend>
                  {!readOnlyAll && <button type="button" onClick={() => toggleGroup(keys)} className="text-xs text-brand-700 hover:underline">Toggle all</button>}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {keys.map((k) => (
                    <label key={k} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" disabled={readOnlyAll} checked={readOnlyAll || draft.permissions.includes(k)} onChange={() => toggle(k)} />
                      {cap(k.split('.')[1])}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>

          {!readOnlyAll && (
            <div className="flex items-center justify-between">
              <button disabled={saving} className="btn btn-primary">{saving ? 'Saving…' : 'Save role'}</button>
              {sel !== 'new' && !lockName && (
                <button type="button" onClick={() => setConfirm(true)} className="btn btn-outline-danger"><Trash2 size={15} /> Delete role</button>
              )}
            </div>
          )}
        </form>
      )}

      {confirm && <ConfirmDialog title="Delete role" busy={saving} message={`Delete the role "${role?.name}"? Roles that still have users cannot be deleted.`} onConfirm={remove} onCancel={() => setConfirm(false)} />}
    </div>
  );
}
