import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { inputCls } from '../../lib/constants.js';
import { Avatar } from './chat-ui.jsx';

// Search-as-you-type list of colleagues. `onPick` receives the person card.
export function PeoplePicker({ onPick, exclude = [], autoFocus }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  useEffect(() => {
    const t = setTimeout(() => api(`/chat/people?q=${encodeURIComponent(q)}`).then(setRows).catch(() => setRows([])), 200);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="space-y-2">
      <div className="relative"><Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
        <input autoFocus={autoFocus} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or ID" className={`${inputCls} pl-9`} /></div>
      <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
        {rows.filter((r) => !exclude.includes(r.userId)).map((p) => (
          <li key={p.userId}>
            <button type="button" onClick={() => onPick(p)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-slate-50">
              <Avatar name={p.name} id={p.userId} size={36} />
              <span className="min-w-0"><span className="block truncate text-sm font-medium">{p.name}</span><span className="block truncate text-xs text-slate-400">{p.subtitle}</span></span>
            </button>
          </li>
        ))}
        {rows.filter((r) => !exclude.includes(r.userId)).length === 0 && <li className="px-3 py-6 text-center text-sm text-slate-400">No one found.</li>}
      </ul>
    </div>
  );
}

export default function NewChatModal({ onClose, onOpen }) {
  const toast = useToast();
  const { can } = useAuth();
  const [tab, setTab] = useState('direct');
  const [picked, setPicked] = useState([]);
  const [title, setTitle] = useState('');
  const [departments, setDepartments] = useState([]);
  const [departmentId, setDepartmentId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (can('chat.manage')) api('/org/departments?limit=200').then((d) => setDepartments(d.items)).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openDirect = async (p) => {
    try { const r = await api('/chat/conversations', { method: 'POST', body: { type: 'DIRECT', userId: p.userId } }); onOpen(r.id); }
    catch (e) { toast.error(e.message); }
  };
  const createGroup = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const body = { type: 'GROUP', title: title.trim(), memberIds: picked.map((p) => p.userId), ...(departmentId && { addDepartmentId: departmentId }) };
      const r = await api('/chat/conversations', { method: 'POST', body }); onOpen(r.id);
    } catch (err) { setError(err.details?.map((d) => d.message).join('; ') || err.message); } finally { setBusy(false); }
  };

  return (
    <Modal title="New chat" onClose={onClose}>
      <div className="mb-4 flex gap-1 rounded-lg bg-slate-100 p-1 text-sm">
        {[['direct', 'Message someone'], ['group', 'New group']].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`flex-1 rounded-md py-1.5 ${tab === k ? 'bg-white font-medium shadow-sm' : 'text-slate-500'}`}>{l}</button>
        ))}
      </div>
      {tab === 'direct' ? <PeoplePicker autoFocus onPick={openDirect} /> : (
        <form onSubmit={createGroup} className="space-y-3">
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <input required maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Group name" className={inputCls} />
          {picked.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {picked.map((p) => (
                <span key={p.userId} className="flex items-center gap-1 rounded-full bg-brand-50 py-1 pl-3 pr-1.5 text-xs text-brand-700">
                  {p.name}<button type="button" onClick={() => setPicked(picked.filter((x) => x.userId !== p.userId))} aria-label={`Remove ${p.name}`}><X size={13} /></button>
                </span>
              ))}
            </div>
          )}
          <PeoplePicker exclude={picked.map((p) => p.userId)} onPick={(p) => setPicked([...picked, p])} />
          {can('chat.manage') && (
            <label className="block text-sm"><span className="mb-1 block text-slate-600">Also add everyone in a department (HR)</span>
              <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className={inputCls}>
                <option value="">No</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select></label>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
            <button disabled={busy || !title.trim() || (!picked.length && !departmentId)} className="btn btn-primary">{busy ? 'Creating…' : 'Create group'}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
