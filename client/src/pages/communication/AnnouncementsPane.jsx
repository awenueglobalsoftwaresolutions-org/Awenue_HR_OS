import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Megaphone, Pin, Plus, Settings2 } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { AnnouncementForm, Manage } from '../announcements/Announcements.jsx';
import { Avatar, clock, dayLabel, sameDay } from './chat-ui.jsx';

const BG = { backgroundColor: '#EAF4EA', backgroundImage: 'radial-gradient(#C2EDC0 1px, transparent 1px)', backgroundSize: '18px 18px' };
const AUDIENCE = { ALL: 'Everyone', DEPARTMENT: 'Department', LOCATION: 'Location', TEAM: 'Team' };

// The company announcements channel: official posts shown as chat bubbles. Only HR can post.
export default function AnnouncementsPane({ onBack, onRead }) {
  const { can } = useAuth();
  const toast = useToast();
  const manage = can('announcements.manage');
  const [items, setItems] = useState(null);
  const [mode, setMode] = useState('feed');
  const [composing, setComposing] = useState(false);
  const scroller = useRef(null);
  const marked = useRef(false);

  const load = useCallback(async () => {
    try {
      const d = await api('/announcements?limit=50');
      setItems(d.items);
      if (d.unread > 0 && !marked.current) { marked.current = true; await api('/announcements/read-all', { method: 'POST' }).catch(() => {}); onRead?.(); }
    } catch (e) { toast.error(e.message); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) { marked.current = false; load(); } }, 30000); return () => clearInterval(t); }, [load]);
  const scrolledFor = useRef('');
  // Scroll to the newest post when the channel opens or a post is added, not on every refresh.
  useLayoutEffect(() => {
    if (mode !== 'feed' || !items || !scroller.current) return;
    const key = `${mode}:${items.length}`;
    if (scrolledFor.current !== key) { scroller.current.scrollTop = scroller.current.scrollHeight; scrolledFor.current = key; }
  }, [items, mode]);

  const acknowledge = async (a) => {
    try { await api(`/announcements/${a.id}/acknowledge`, { method: 'POST' }); toast.success('Thanks, acknowledged'); load(); }
    catch (e) { toast.error(e.message); }
  };

  const pinned = (items ?? []).filter((a) => a.pinned);
  const chronological = [...(items ?? [])].sort((a, b) => new Date(a.publishedAt) - new Date(b.publishedAt));

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
        <button onClick={onBack} className="rounded p-1 text-slate-500 hover:bg-slate-200 md:hidden" aria-label="Back to chats"><ArrowLeft size={20} /></button>
        <Avatar icon={Megaphone} name="Announcements" />
        <div className="min-w-0 flex-1"><p className="truncate font-medium">Company announcements</p><p className="truncate text-xs text-slate-500">Official updates · only HR can post</p></div>
        {manage && (
          <button onClick={() => setMode(mode === 'feed' ? 'manage' : 'feed')} className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs hover:bg-slate-50">
            <Settings2 size={14} /> {mode === 'feed' ? 'Manage posts' : 'Back to channel'}
          </button>
        )}
      </header>

      {mode === 'manage' ? <div className="flex-1 overflow-y-auto bg-white p-4"><Manage /></div> : (
        <>
          {pinned.length > 0 && (
            <div className="space-y-1 border-b border-slate-200 bg-white px-4 py-2 text-xs">
              {pinned.map((a) => <p key={a.id} className="flex items-center gap-2 text-slate-600"><Pin size={12} className="shrink-0 text-brand-600" /><span className="truncate font-medium">{a.title}</span></p>)}
            </div>
          )}
          <div ref={scroller} style={BG} className="flex-1 space-y-2 overflow-y-auto px-3 py-3 sm:px-8">
            {!items && <p className="py-10 text-center text-sm text-slate-500 loading-cell">Loading…</p>}
            {items?.length === 0 && <p className="mx-auto max-w-xs rounded-lg bg-white/90 px-4 py-2 text-center text-xs text-slate-500">No announcements yet.</p>}
            {chronological.map((a, i) => {
              const prev = chronological[i - 1];
              const newDay = !prev || !sameDay(new Date(prev.publishedAt), new Date(a.publishedAt));
              return (
                <div key={a.id}>
                  {newDay && <div className="flex justify-center py-2"><span className="rounded-lg bg-white/90 px-3 py-1 text-xs text-slate-500 shadow-sm">{dayLabel(a.publishedAt)}</span></div>}
                  <div className="max-w-[85%] rounded-lg bg-white px-3 py-2 shadow-sm sm:max-w-[70%]">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-brand-700">{a.pinned && <Pin size={11} />}{a.author}{a.audience !== 'ALL' && <span className="rounded bg-slate-100 px-1.5 py-0.5 font-normal text-slate-500">{AUDIENCE[a.audience]} only</span>}</p>
                    <p className="mt-0.5 font-semibold">{a.title}</p>
                    <p className="mt-1 whitespace-pre-line break-words text-sm text-slate-700">{a.body}</p>
                    {a.requiresAck && (
                      <div className="mt-2">
                        {a.acknowledged
                          ? <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700"><Check size={13} /> You acknowledged this</span>
                          : <button onClick={() => acknowledge(a)} className="rounded-lg border border-green-600 px-3 py-1 text-xs font-medium text-green-700 hover:bg-green-50">I have read and acknowledge</button>}
                      </div>
                    )}
                    <p className="mt-1 text-right text-[11px] text-slate-400">{clock(a.publishedAt)}</p>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-2.5">
            {manage
              ? <button onClick={() => setComposing(true)} className="flex w-full items-center justify-center gap-2 rounded-full bg-green-600 py-2.5 text-sm font-medium text-white hover:bg-green-700"><Plus size={16} /> New announcement</button>
              : <p className="text-center text-xs text-slate-500">Only HR can post in this channel.</p>}
          </div>
        </>
      )}
      {composing && <AnnouncementForm item={null} onClose={() => setComposing(false)} onDone={() => { setComposing(false); marked.current = false; load(); }} />}
    </div>
  );
}
