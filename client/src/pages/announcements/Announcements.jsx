import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Pencil, Pin, Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { ConfirmDialog, Modal } from '../../components/ui/Modal.jsx';
import { fmtDate, inputCls } from '../../lib/constants.js';

const STATUS = { draft: ['Draft', 'bg-slate-100 text-slate-600'], scheduled: ['Scheduled', 'bg-sky-50 text-sky-700'], published: ['Published', 'bg-green-50 text-green-700'], expired: ['Expired', 'bg-amber-50 text-amber-700'] };
const AUDIENCE = { ALL: 'Everyone', DEPARTMENT: 'Department', LOCATION: 'Location', TEAM: 'Team' };
const LIST_FOR = { DEPARTMENT: ['/org/departments?limit=200', 'name'], LOCATION: ['/org/locations?limit=200', 'name'], TEAM: ['/org/teams?limit=200', 'name'] };
const localInput = (iso) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');

function Feed() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [open, setOpen] = useState(null);
  const load = useCallback(() => api(`/announcements?limit=50${unreadOnly ? '&unreadOnly=true' : ''}`).then(setData).catch((e) => toast.error(e.message)), [unreadOnly]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const toggle = async (a) => {
    setOpen(open === a.id ? null : a.id);
    if (!a.read) { await api(`/announcements/${a.id}/read`, { method: 'POST' }).catch(() => {}); load(); }
  };
  const acknowledge = async (a) => {
    try { await api(`/announcements/${a.id}/acknowledge`, { method: 'POST' }); toast.success('Thanks, acknowledged'); load(); }
    catch (e) { toast.error(e.message); }
  };
  const markAll = async () => { await api('/announcements/read-all', { method: 'POST' }).catch(() => {}); load(); };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} /> Unread only</label>
        {data?.unread > 0 && <button onClick={markAll} className="text-sm text-brand-700 hover:underline">Mark all read ({data.unread})</button>}
      </div>
      {!data && <p className="loading">Loading…</p>}
      {data?.items.length === 0 && <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-400">No announcements for you right now.</p>}
      <ul className="space-y-3">
        {data?.items.map((a) => (
          <li key={a.id} className={`rounded-xl border bg-white ${a.pinned ? 'border-brand-500' : 'border-slate-200'}`}>
            <button onClick={() => toggle(a)} className="flex w-full items-start gap-3 p-4 text-left">
              <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${a.read ? 'bg-transparent' : 'bg-brand-600'}`} aria-label={a.read ? 'Read' : 'Unread'} />
              <div className="min-w-0 flex-1">
                <p className={`flex items-center gap-2 ${a.read ? 'font-medium text-slate-700' : 'font-semibold'}`}>
                  {a.pinned && <Pin size={13} className="text-brand-600" />}{a.title}
                  {a.requiresAck && <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${a.acknowledged ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'}`}>{a.acknowledged ? 'Acknowledged' : 'Please acknowledge'}</span>}
                </p>
                <p className="text-xs text-slate-400">{a.author} · {fmtDate(a.publishedAt)}{a.audience !== 'ALL' && ` · ${AUDIENCE[a.audience]} only`}</p>
              </div>
            </button>
            {open === a.id && (
              <div className="space-y-3 border-t border-slate-100 px-4 py-3 pl-9">
                <div className="whitespace-pre-line text-sm text-slate-700">{a.body}</div>
                {a.requiresAck && !a.acknowledged && <button onClick={() => acknowledge(a)} className="btn btn-primary">I have read and acknowledge this</button>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AnnouncementForm({ item, onClose, onDone }) {
  const toast = useToast();
  const [v, setV] = useState({
    title: item?.title ?? '', body: item?.body ?? '', audience: item?.audience ?? 'ALL', audienceId: item?.audienceId ?? '',
    mode: 'now', publishAt: '', expiresOn: item?.expiresAt ? new Date(new Date(item.expiresAt) - 864e5).toISOString().slice(0, 10) : '',
    requiresAck: item?.requiresAck ?? false, pinned: item?.pinned ?? false,
  });
  const [targets, setTargets] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const live = item?.status === 'published' || item?.status === 'expired';
  useEffect(() => {
    if (!LIST_FOR[v.audience]) { setTargets([]); return; }
    const [url] = LIST_FOR[v.audience];
    api(url).then((d) => setTargets(d.items)).catch(() => setTargets([]));
  }, [v.audience]);

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    const body = { title: v.title.trim(), body: v.body.trim(), audience: v.audience, audienceId: v.audience === 'ALL' ? null : v.audienceId || null, requiresAck: v.requiresAck, pinned: v.pinned, expiresOn: v.expiresOn || null };
    if (!live && !item) {
      if (v.mode === 'now') body.publish = true;
      if (v.mode === 'later') body.publishAt = new Date(v.publishAt).toISOString();
    } else if (!live && item && v.mode === 'now') {
      body.publish = true;
    } else if (!live && item && v.mode === 'later') {
      body.publishAt = new Date(v.publishAt).toISOString();
    }
    try {
      await api(item ? `/announcements/manage/${item.id}` : '/announcements/manage', { method: item ? 'PATCH' : 'POST', body });
      toast.success(item ? 'Announcement updated' : body.publish ? 'Published' : body.publishAt ? 'Scheduled' : 'Draft saved');
      onDone();
    } catch (err) { setError(err.details?.map((d) => d.message).join('; ') || err.message); } finally { setBusy(false); }
  };

  return (
    <Modal title={item ? 'Edit announcement' : 'New announcement'} onClose={onClose} size="lg">
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <label className="block text-sm"><span className="mb-1 block text-slate-600">Title *</span><input required maxLength={150} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} className={inputCls} /></label>
        <label className="block text-sm"><span className="mb-1 block text-slate-600">Message *</span><textarea required rows={5} maxLength={5000} value={v.body} onChange={(e) => setV({ ...v, body: e.target.value })} className={inputCls} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm"><span className="mb-1 block text-slate-600">Audience</span>
            <select value={v.audience} onChange={(e) => setV({ ...v, audience: e.target.value, audienceId: '' })} className={inputCls}>
              {Object.entries(AUDIENCE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select></label>
          {v.audience !== 'ALL' && (
            <label className="block text-sm"><span className="mb-1 block text-slate-600">{AUDIENCE[v.audience]} *</span>
              <select required value={v.audienceId} onChange={(e) => setV({ ...v, audienceId: e.target.value })} className={inputCls}>
                <option value="">Choose…</option>{targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select></label>
          )}
        </div>
        {!live && (
          <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
            <legend className="px-1 text-slate-600">Publishing</legend>
            <label className="flex items-center gap-2"><input type="radio" checked={v.mode === 'now'} onChange={() => setV({ ...v, mode: 'now' })} /> Publish now and notify the audience</label>
            <label className="flex items-center gap-2"><input type="radio" checked={v.mode === 'later'} onChange={() => setV({ ...v, mode: 'later' })} /> Schedule
              <input type="datetime-local" disabled={v.mode !== 'later'} required={v.mode === 'later'} value={v.publishAt} min={localInput(new Date().toISOString())} onChange={(e) => setV({ ...v, publishAt: e.target.value })} className={`${inputCls} w-auto`} /></label>
            {item && <label className="flex items-center gap-2"><input type="radio" checked={v.mode === 'draft'} onChange={() => setV({ ...v, mode: 'draft' })} /> Keep as draft</label>}
          </fieldset>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm"><span className="mb-1 block text-slate-600">Visible until (optional)</span><input type="date" value={v.expiresOn} onChange={(e) => setV({ ...v, expiresOn: e.target.value })} className={inputCls} /></label>
          <div className="flex flex-col justify-end gap-2 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={v.requiresAck} onChange={(e) => setV({ ...v, requiresAck: e.target.checked })} /> Needs acknowledgement (policies)</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={v.pinned} onChange={(e) => setV({ ...v, pinned: e.target.checked })} /> Pin to top of feed</label>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button disabled={busy} className="btn btn-primary">{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}

export function Manage() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState(null);
  const [stats, setStats] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api(`/announcements/manage?limit=50${status ? `&status=${status}` : ''}`).then(setData).catch((e) => toast.error(e.message)), [status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const publishDraft = async (a) => {
    try { await api(`/announcements/manage/${a.id}`, { method: 'PATCH', body: { publish: true } }); toast.success('Published'); load(); }
    catch (e) { toast.error(e.message); }
  };
  const openStats = async (a) => {
    try { setStats({ title: a.title, ...(await api(`/announcements/manage/${a.id}/stats`)) }); } catch (e) { toast.error(e.message); }
  };
  const remove = async () => {
    setBusy(true);
    try { await api(`/announcements/manage/${toDelete.id}`, { method: 'DELETE' }); toast.success('Deleted'); setToDelete(null); load(); }
    catch (e) { toast.error(e.message); setToDelete(null); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${inputCls} w-44`}>
          <option value="">All</option><option value="draft">Drafts</option><option value="scheduled">Scheduled</option><option value="published">Published</option><option value="expired">Expired</option>
        </select>
        <button onClick={() => setEditing({})} className="btn btn-primary"><Plus size={16} /> New announcement</button>
      </div>
      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>{['Title', 'Audience', 'Status', 'Publishes', ''].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {!data && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400 loading-cell">Loading…</td></tr>}
            {data?.items.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">Nothing here yet.</td></tr>}
            {data?.items.map((a) => (
              <tr key={a.id} className="border-b border-slate-100 last:border-0">
                <td className="px-4 py-3 font-medium">{a.title}{a.requiresAck && <span className="ml-2 text-xs text-amber-700">ack</span>}{a.pinned && <span className="ml-2 text-xs text-brand-700">pinned</span>}</td>
                <td className="px-4 py-3 text-slate-500">{AUDIENCE[a.audience]}</td>
                <td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[a.status][1]}`}>{STATUS[a.status][0]}</span></td>
                <td className="px-4 py-3 text-slate-500">{a.publishedAt ? fmtDate(a.publishedAt) : '—'}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1">
                    {a.status === 'draft' && <button onClick={() => publishDraft(a)} className="btn btn-secondary btn-sm text-green-700">Publish now</button>}
                    {a.status !== 'draft' && <button onClick={() => openStats(a)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Read and acknowledgement stats"><BarChart3 size={15} /></button>}
                    <button onClick={() => setEditing(a)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Edit"><Pencil size={15} /></button>
                    <button onClick={() => setToDelete(a)} className="rounded p-1.5 text-red-500 hover:bg-red-50" aria-label="Delete"><Trash2 size={15} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && <AnnouncementForm item={editing.id ? editing : null} onClose={() => setEditing(null)} onDone={() => { setEditing(null); load(); }} />}
      {stats && (
        <Modal title={`Reach · ${stats.title}`} onClose={() => setStats(null)}>
          <dl className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg bg-slate-50 p-3"><dt className="text-xs text-slate-500">Audience</dt><dd className="text-xl font-semibold">{stats.targetCount}</dd></div>
            <div className="rounded-lg bg-slate-50 p-3"><dt className="text-xs text-slate-500">Read</dt><dd className="text-xl font-semibold">{stats.read}</dd></div>
            <div className="rounded-lg bg-slate-50 p-3"><dt className="text-xs text-slate-500">Acknowledged</dt><dd className="text-xl font-semibold">{stats.requiresAck ? stats.acknowledged : '—'}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-slate-400">Counts cover active employees with a login in the audience.</p>
        </Modal>
      )}
      {toDelete && <ConfirmDialog title="Delete announcement" busy={busy} message={`Delete "${toDelete.title}"? It will disappear from everyone's feed.`} onConfirm={remove} onCancel={() => setToDelete(null)} />}
    </div>
  );
}

export default function Announcements() {
  const { can } = useAuth();
  const [tab, setTab] = useState('Feed');
  const tabs = ['Feed', can('announcements.manage') && 'Manage'].filter(Boolean);
  return (
    <div className="space-y-6">
      <h1 className="page-title">Communication</h1>
      {tabs.length > 1 && (
        <div className="flex gap-1 overflow-x-auto border-b border-slate-200">
          {tabs.map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`tab ${tab === t ? 'tab-active' : ''}`}>{t}</button>
          ))}
        </div>
      )}
      {tab === 'Feed' ? <Feed /> : <Manage />}
    </div>
  );
}
