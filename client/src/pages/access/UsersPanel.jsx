import { useCallback, useEffect, useState } from 'react';
import { KeyRound, Search } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import { fmtDate, fullName, inputCls } from '../../lib/constants.js';
import Pager from '../../components/ui/Pager.jsx';

const LIMIT = 15;

export default function UsersPanel() {
  const { user: me, can } = useAuth();
  const toast = useToast();
  const canManage = can('users.manage');
  const [data, setData] = useState({ items: [], total: 0 });
  const [roles, setRoles] = useState([]);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ q: '', roleId: '', status: '' });
  const [loading, setLoading] = useState(true);
  const [reset, setReset] = useState(null); // { user, password, error }
  const [busy, setBusy] = useState(false);

  useEffect(() => { api('/access/roles').then(setRoles).catch(() => {}); }, []);
  useEffect(() => { setPage(1); }, [filters]);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: LIMIT });
      Object.entries(filters).forEach(([k, v]) => v && params.set(k, v));
      setData(await api(`/access/users?${params}`));
    } catch (e) { toast.error(e.message); } finally { setLoading(false); }
  }, [page, filters]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const patch = async (u, body, msg) => {
    try { await api(`/access/users/${u.id}`, { method: 'PATCH', body }); toast.success(msg); load(); } catch (e) { toast.error(e.message); load(); }
  };
  const doReset = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      await api(`/access/users/${reset.user.id}/reset-password`, { method: 'POST', body: { password: reset.password } });
      toast.success('Password reset. The user is signed out of existing sessions.'); setReset(null);
    } catch (err) { setReset((r) => ({ ...r, error: err.details?.map((d) => d.message).join('; ') || err.message })); } finally { setBusy(false); }
  };

  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const pages = Math.max(1, Math.ceil(data.total / LIMIT));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={filters.q} onChange={set('q')} placeholder="Search email, name or ID…" className={`${inputCls} w-72 pl-9`} />
        </div>
        <select value={filters.roleId} onChange={set('roleId')} className={`${inputCls} w-44`}>
          <option value="">All roles</option>
          {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <select value={filters.status} onChange={set('status')} className={`${inputCls} w-36`}>
          <option value="">Any status</option><option value="active">Active</option><option value="inactive">Inactive</option>
        </select>
      </div>

      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>{['User', 'Role', 'Status', 'Last login', ''].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400 loading-cell">Loading…</td></tr>}
            {!loading && data.items.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">No users found.</td></tr>}
            {!loading && data.items.map((u) => {
              const self = u.id === me.id;
              return (
                <tr key={u.id} className="border-b border-slate-100 last:border-0">
                  <td className="px-4 py-3">
                    <p className="font-medium">{u.employee ? fullName(u.employee) : u.email}{self && <span className="ml-2 text-xs text-slate-400">(you)</span>}</p>
                    <p className="text-xs text-slate-400">{u.email}{u.employee && ` · ${u.employee.employeeCode}`}</p>
                  </td>
                  <td className="px-4 py-3">
                    {canManage && !self ? (
                      <select value={u.role.id} onChange={(e) => patch(u, { roleId: e.target.value }, 'Role updated')} className="rounded-lg border border-slate-300 px-2 py-1 text-sm">
                        {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    ) : u.role.name}
                  </td>
                  <td className="px-4 py-3"><StatusBadge active={u.isActive} /></td>
                  <td className="px-4 py-3 text-slate-500">{u.lastLoginAt ? fmtDate(u.lastLoginAt) : 'Never'}</td>
                  <td className="px-4 py-3">
                    {canManage && (
                      <div className="flex justify-end gap-2">
                        <button onClick={() => setReset({ user: u, password: '', error: '' })} className="btn btn-secondary btn-sm gap-1"><KeyRound size={13} /> Reset password</button>
                        {!self && <button onClick={() => patch(u, { isActive: !u.isActive }, u.isActive ? 'User deactivated' : 'User activated')} className="btn btn-secondary btn-sm">{u.isActive ? 'Deactivate' : 'Activate'}</button>}
                      </div>
                    )}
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

      {reset && (
        <Modal title="Reset password" onClose={() => setReset(null)}>
          <form onSubmit={doReset} className="space-y-4">
            {reset.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{reset.error}</p>}
            <p className="text-sm text-slate-500">Set a new temporary password for {reset.user.email}. Share it with them securely.</p>
            <input required minLength={10} type="password" autoComplete="new-password" placeholder="New password (min 10 characters)" value={reset.password}
              onChange={(e) => setReset({ ...reset, password: e.target.value })} className={inputCls} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReset(null)} className="btn btn-secondary">Cancel</button>
              <button disabled={busy} className="btn btn-primary">{busy ? 'Saving…' : 'Reset password'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
