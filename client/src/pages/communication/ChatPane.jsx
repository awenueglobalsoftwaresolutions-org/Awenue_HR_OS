import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, CornerUpLeft, Send, Trash2, X } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useToast } from '../../components/ui/Toast.jsx';
import { ConfirmDialog } from '../../components/ui/Modal.jsx';
import { Avatar, Ticks, clock, dayLabel, sameDay, textColorFor } from './chat-ui.jsx';
import GroupInfo from './GroupInfo.jsx';

const PAGE = 40;
const BG = { backgroundColor: '#EAF4EA', backgroundImage: 'radial-gradient(#C2EDC0 1px, transparent 1px)', backgroundSize: '18px 18px' };

export default function ChatPane({ summary, onBack, onChanged, onLeft }) {
  const toast = useToast();
  const id = summary.id;
  const isGroup = summary.type === 'GROUP';
  const [msgs, setMsgs] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [sending, setSending] = useState(false);
  const [selected, setSelected] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [showInfo, setShowInfo] = useState(false);
  const [showJump, setShowJump] = useState(false);
  const scroller = useRef(null);
  const stick = useRef(true);
  const restore = useRef(null);
  const readMarker = useRef(null);

  const loadLatest = useCallback(async (initial = false) => {
    try {
      const d = await api(`/chat/conversations/${id}/messages?limit=${PAGE}`);
      setMsgs((prev) => {
        if (initial || !prev.length) return d.items;
        const first = d.items[0]?.createdAt;
        return [...(first ? prev.filter((m) => m.createdAt < first) : []), ...d.items];
      });
      if (initial) { setHasMore(d.hasMore); setLoaded(true); }
      const lastIncoming = [...d.items].reverse().find((m) => !m.mine && m.kind === 'TEXT')?.id;
      if (lastIncoming && lastIncoming !== readMarker.current && !document.hidden) {
        readMarker.current = lastIncoming;
        await api(`/chat/conversations/${id}/read`, { method: 'POST' }).catch(() => {});
        onChanged?.();
      }
    } catch (e) {
      if (e.status === 404) onLeft?.(); // removed from the group, or the chat is gone
    }
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setMsgs([]); setLoaded(false); setReplyTo(null); setText(''); setSelected(null); readMarker.current = null; stick.current = true;
    loadLatest(true);
    const t = setInterval(() => { if (!document.hidden) loadLatest(false); }, 4000);
    const onVisible = () => { if (!document.hidden) loadLatest(false); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible); };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (restore.current != null) { el.scrollTop = el.scrollHeight - restore.current; restore.current = null; }
    else if (stick.current) el.scrollTop = el.scrollHeight;
  }, [msgs, replyTo]);

  const onScroll = () => { const el = scroller.current; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; setShowJump(!stick.current); };
  const jumpToLatest = () => { const el = scroller.current; stick.current = true; el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); };
  const loadOlder = async () => {
    const el = scroller.current;
    restore.current = el.scrollHeight - el.scrollTop;
    try {
      const d = await api(`/chat/conversations/${id}/messages?limit=${PAGE}&before=${encodeURIComponent(msgs[0].createdAt)}`);
      setMsgs((prev) => [...d.items, ...prev]); setHasMore(d.hasMore);
    } catch (e) { restore.current = null; toast.error(e.message); }
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      await api(`/chat/conversations/${id}/messages`, { method: 'POST', body: { body, ...(replyTo && { replyToId: replyTo.id }) } });
      setText(''); setReplyTo(null); stick.current = true;
      await loadLatest(false); onChanged?.();
    } catch (e) { toast.error(e.message); } finally { setSending(false); }
  };
  const onKey = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };
  const remove = async () => {
    try { await api(`/chat/messages/${toDelete.id}`, { method: 'DELETE' }); setToDelete(null); await loadLatest(false); onChanged?.(); }
    catch (e) { toast.error(e.message); setToDelete(null); }
  };

  const rows = [];
  msgs.forEach((m, i) => {
    const prev = msgs[i - 1];
    if (!prev || !sameDay(new Date(prev.createdAt), new Date(m.createdAt))) rows.push({ type: 'day', key: `d-${m.id}`, label: dayLabel(m.createdAt) });
    const showName = isGroup && !m.mine && m.kind === 'TEXT' && (!prev || prev.kind !== 'TEXT' || prev.senderId !== m.senderId || rows[rows.length - 1].type === 'day');
    rows.push({ type: 'msg', key: m.id, m, showName });
  });

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
        <button onClick={onBack} className="rounded p-1 text-slate-500 hover:bg-slate-200 md:hidden" aria-label="Back to chats"><ArrowLeft size={20} /></button>
        <button onClick={() => isGroup && setShowInfo(true)} className={`flex min-w-0 flex-1 items-center gap-3 text-left ${isGroup ? '' : 'cursor-default'}`}>
          <Avatar name={summary.title} id={id} group={isGroup} />
          <span className="min-w-0"><span className="block truncate font-medium">{summary.title}</span>
            <span className="block truncate text-xs text-slate-500">{isGroup ? `${summary.memberCount} members · tap for group info` : summary.subtitle}</span></span>
        </button>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col">
      <div ref={scroller} onScroll={onScroll} style={BG} className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-3 sm:px-8">
        {!loaded && <p className="py-10 text-center text-sm text-slate-500 loading-cell">Loading…</p>}
        {loaded && hasMore && <div className="text-center"><button onClick={loadOlder} className="rounded-full bg-white/90 px-4 py-1 text-xs text-slate-600 shadow-sm hover:bg-white">Load earlier messages</button></div>}
        {loaded && msgs.length === 0 && <p className="mx-auto max-w-xs rounded-lg bg-amber-50 px-4 py-2 text-center text-xs text-slate-600">No messages yet. Say hello 👋</p>}
        {rows.map((r) => {
          if (r.type === 'day') return <div key={r.key} className="flex justify-center py-2"><span className="rounded-lg bg-white/90 px-3 py-1 text-xs text-slate-500 shadow-sm">{r.label}</span></div>;
          const { m, showName } = r;
          if (m.kind === 'SYSTEM') return <div key={r.key} className="flex justify-center py-1"><span className="rounded-lg bg-white/80 px-3 py-1 text-center text-xs text-slate-500 shadow-sm">{m.body}</span></div>;
          const actions = (
            <div className={`${selected === m.id ? 'flex' : 'hidden'} items-center gap-1 self-center group-hover:flex`}>
              {!m.deleted && <button onClick={() => { setReplyTo({ id: m.id, senderName: m.mine ? 'You' : m.senderName, body: m.body }); setSelected(null); }} className="rounded-full bg-white p-1.5 text-slate-500 shadow hover:text-brand-700" aria-label="Reply"><CornerUpLeft size={14} /></button>}
              {m.canDelete && <button onClick={() => setToDelete(m)} className="rounded-full bg-white p-1.5 text-slate-500 shadow hover:text-red-600" aria-label="Delete for everyone"><Trash2 size={14} /></button>}
            </div>
          );
          return (
            <div key={r.key} className={`group flex gap-1 ${m.mine ? 'justify-end' : 'justify-start'} ${showName ? 'mt-2' : ''}`}>
              {m.mine && actions}
              <div onClick={() => setSelected(selected === m.id ? null : m.id)} className={`max-w-[80%] rounded-lg px-2.5 py-1.5 shadow-sm sm:max-w-[65%] ${m.mine ? 'bg-brand-200' : 'bg-white'}`}>
                {showName && <p className={`text-xs font-semibold ${textColorFor(m.senderId)}`}>{m.senderName}</p>}
                {m.replyTo && (
                  <div className="mb-1 rounded border-l-4 border-brand-500 bg-black/5 px-2 py-1 text-xs">
                    <p className="font-medium text-brand-700">{m.replyTo.senderName}</p>
                    <p className="truncate text-slate-600">{m.replyTo.deleted ? 'This message was deleted' : m.replyTo.body}</p>
                  </div>
                )}
                {m.deleted ? <p className="text-sm italic text-slate-400">🚫 This message was deleted</p> : <p className="whitespace-pre-wrap break-words text-sm [overflow-wrap:anywhere]">{m.body}</p>}
                <span className="float-right -mb-0.5 ml-3 mt-1 flex items-center gap-1 text-[11px] text-slate-400">{clock(m.createdAt)}{m.mine && !m.deleted && <Ticks status={m.status} />}</span>
                <span className="clear-both block" />
              </div>
              {!m.mine && actions}
            </div>
          );
        })}
      </div>
      {showJump && <button onClick={jumpToLatest} className="absolute bottom-4 right-4 flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-600 shadow-lg hover:text-brand-700" aria-label="Jump to latest message"><ArrowDown size={18} /></button>}
      </div>

      {replyTo && (
        <div className="flex items-start justify-between gap-3 border-t border-slate-200 bg-slate-100 px-4 py-2 text-xs">
          <div className="min-w-0 border-l-4 border-brand-500 pl-2"><p className="font-medium text-brand-700">Replying to {replyTo.senderName}</p><p className="truncate text-slate-600">{replyTo.body}</p></div>
          <button onClick={() => setReplyTo(null)} className="rounded p-1 text-slate-500 hover:bg-slate-200" aria-label="Cancel reply"><X size={14} /></button>
        </div>
      )}
      <div className="flex items-end gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2.5">
        <textarea rows={Math.min(5, text.split('\n').length)} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey}
          placeholder="Type a message" className="max-h-32 flex-1 resize-none rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm outline-none focus:border-brand-500" />
        <button onClick={send} disabled={!text.trim() || sending} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-green-600 text-white hover:bg-green-700 disabled:opacity-40" aria-label="Send"><Send size={18} /></button>
      </div>
      {text.length > 1800 && <p className="bg-slate-50 px-4 pb-1 text-right text-[11px] text-slate-400">{text.length}/2000</p>}

      {toDelete && <ConfirmDialog title="Delete message" confirmLabel="Delete for everyone" message="This message will be removed for everyone in this chat. You can only do this within 48 hours of sending." onConfirm={remove} onCancel={() => setToDelete(null)} />}
      {showInfo && <GroupInfo conversationId={id} onClose={() => setShowInfo(false)} onChanged={onChanged} onLeft={() => { setShowInfo(false); onLeft?.(); }} />}
    </div>
  );
}
