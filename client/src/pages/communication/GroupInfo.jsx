import { useCallback, useEffect, useState } from 'react';
import { LogOut, Pencil, UserMinus } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useToast } from '../../components/ui/Toast.jsx';
import { ConfirmDialog, Modal } from '../../components/ui/Modal.jsx';
import { inputCls } from '../../lib/constants.js';
import { Avatar } from './chat-ui.jsx';
import { PeoplePicker } from './NewChatModal.jsx';

export default function GroupInfo({ conversationId, onClose, onChanged, onLeft }) {
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [adding, setAdding] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const load = useCallback(() => api(`/chat/conversations/${conversationId}`).then(setInfo).catch((e) => { toast.error(e.message); onClose(); }), [conversationId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const act = async (fn, msg) => { try { await fn(); if (msg) toast.success(msg); await load(); onChanged?.(); } catch (e) { toast.error(e.message); } };

  if (!info) return <Modal title="Group info" onClose={onClose}><p className="loading">Loading…</p></Modal>;
  const me = info.members.find((m) => m.you);
  return (
    <Modal title="Group info" onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-col items-center gap-2 text-center">
          <Avatar name={info.title} id={info.id} size={64} group />
          {renaming === null ? (
            <p className="flex items-center gap-2 text-lg font-semibold">{info.title}
              {info.isAdmin && <button onClick={() => setRenaming(info.title)} className="rounded p-1 text-slate-400 hover:bg-slate-100" aria-label="Rename group"><Pencil size={14} /></button>}</p>
          ) : (
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); act(() => api(`/chat/conversations/${conversationId}`, { method: 'PATCH', body: { title: renaming.trim() } }).then(() => setRenaming(null)), 'Group renamed'); }}>
              <input autoFocus required maxLength={60} value={renaming} onChange={(e) => setRenaming(e.target.value)} className={`${inputCls} w-56`} />
              <button className="btn btn-primary">Save</button>
            </form>
          )}
          <p className="text-xs text-slate-400">{info.members.length} members</p>
        </div>

        {info.isAdmin && !adding && <button onClick={() => setAdding(true)} className="w-full rounded-lg border border-slate-200 py-2 text-sm text-brand-700 hover:bg-slate-50">Add members</button>}
        {adding && (
          <div className="space-y-2 rounded-lg border border-slate-200 p-3">
            <PeoplePicker autoFocus exclude={info.members.map((m) => m.userId)} onPick={(p) => act(() => api(`/chat/conversations/${conversationId}/members`, { method: 'POST', body: { userIds: [p.userId] } }), `${p.name} added`)} />
            <button onClick={() => setAdding(false)} className="text-xs text-slate-500 hover:underline">Done</button>
          </div>
        )}

        <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
          {info.members.map((m) => (
            <li key={m.userId} className="flex items-center gap-3 px-3 py-2">
              <Avatar name={m.name} id={m.userId} size={36} />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{m.name}{m.you && ' (you)'}</span><span className="block truncate text-xs text-slate-400">{m.subtitle}</span></span>
              {m.role === 'ADMIN' && <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs text-green-700">Admin</span>}
              {info.isAdmin && !m.you && <button onClick={() => act(() => api(`/chat/conversations/${conversationId}/members/${m.userId}`, { method: 'DELETE' }), `${m.name} removed`)} className="rounded p-1.5 text-red-500 hover:bg-red-50" aria-label={`Remove ${m.name}`}><UserMinus size={15} /></button>}
            </li>
          ))}
        </ul>
        <button onClick={() => setConfirmLeave(true)} className="btn btn-outline-danger w-full justify-center"><LogOut size={15} /> Leave group</button>
      </div>
      {confirmLeave && <ConfirmDialog title="Leave group" confirmLabel="Leave" message="You will no longer see this group or its messages. An admin can add you back."
        onCancel={() => setConfirmLeave(false)} onConfirm={() => act(() => api(`/chat/conversations/${conversationId}/members/${me.userId}`, { method: 'DELETE' }).then(() => { setConfirmLeave(false); onLeft?.(); }))} />}
    </Modal>
  );
}
