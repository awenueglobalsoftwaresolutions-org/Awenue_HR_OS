import { useCallback, useEffect, useState } from 'react';
import { Megaphone, MessageSquarePlus, Search } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { Avatar, Ticks, listTime } from './chat-ui.jsx';
import ChatPane from './ChatPane.jsx';
import AnnouncementsPane from './AnnouncementsPane.jsx';
import NewChatModal from './NewChatModal.jsx';

const ANN = 'announcements';

export default function Communication() {
  const { can } = useAuth();
  const chatOn = can('chat.use');
  const annOn = can('announcements.read');
  const [convs, setConvs] = useState(null);
  const [ann, setAnn] = useState({ unread: 0, latest: null });
  const [sel, setSel] = useState(annOn ? ANN : null);
  const [mobile, setMobile] = useState('list'); // 'list' | 'pane' (small screens show one pane at a time)
  const [q, setQ] = useState('');
  const [newChat, setNewChat] = useState(false);

  const loadConvs = useCallback(() => (chatOn ? api('/chat/conversations').then(setConvs).catch(() => {}) : Promise.resolve()), [chatOn]);
  const loadAnn = useCallback(() => (annOn ? api('/announcements?limit=1').then((d) => setAnn({ unread: d.unread, latest: d.items[0]?.title ?? null })).catch(() => {}) : Promise.resolve()), [annOn]);
  useEffect(() => {
    loadConvs(); loadAnn();
    const t = setInterval(() => { if (!document.hidden) { loadConvs(); loadAnn(); } }, 8000);
    return () => clearInterval(t);
  }, [loadConvs, loadAnn]);

  const current = convs?.find((c) => c.id === sel);
  const open = (id) => { setSel(id); setMobile('pane'); };
  const back = () => setMobile('list');
  const left = () => { setSel(annOn ? ANN : null); setMobile('list'); loadConvs(); };
  const needle = q.trim().toLowerCase();
  const visible = (convs ?? []).filter((c) => !needle || c.title.toLowerCase().includes(needle));

  if (!chatOn && !annOn) return <p className="text-slate-500">You do not have access to this module.</p>;

  return (
    <div className="card mx-auto flex h-[calc(100dvh-5.5rem)] max-w-[1400px] overflow-hidden animate-fade-up sm:h-[calc(100dvh-6.5rem)]">
      <aside className={`${mobile === 'pane' ? 'hidden md:flex' : 'flex'} w-full shrink-0 flex-col border-r border-slate-200 md:w-80 lg:w-96`}>
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
          <h1 className="text-lg font-semibold">Chats</h1>
          {chatOn && <button onClick={() => setNewChat(true)} className="rounded-full p-2 text-slate-600 hover:bg-slate-200" aria-label="New chat"><MessageSquarePlus size={20} /></button>}
        </div>
        <div className="border-b border-slate-100 p-2">
          <div className="relative"><Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search chats" className="w-full rounded-lg bg-slate-100 py-2 pl-9 pr-3 text-sm outline-none" /></div>
        </div>
        <ul className="flex-1 overflow-y-auto">
          {annOn && (!needle || 'company announcements'.includes(needle)) && (
            <li>
              <button onClick={() => open(ANN)} className={`flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 ${sel === ANN ? 'bg-slate-100' : ''}`}>
                <Avatar icon={Megaphone} name="Announcements" size={48} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2"><span className="truncate font-medium">Company announcements</span></span>
                  <span className="flex items-center justify-between gap-2"><span className="truncate text-sm text-slate-500">{ann.latest ?? 'Official updates from HR'}</span>
                    {ann.unread > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-green-500 px-1.5 text-xs font-semibold text-white">{ann.unread}</span>}</span>
                </span>
              </button>
            </li>
          )}
          {convs === null && chatOn && <li className="px-4 py-6 text-center text-sm text-slate-400 loading-cell">Loading…</li>}
          {visible.map((c) => (
            <li key={c.id}>
              <button onClick={() => open(c.id)} className={`flex w-full items-center gap-3 border-t border-slate-100 px-4 py-3 text-left hover:bg-slate-50 ${sel === c.id ? 'bg-slate-100' : ''}`}>
                <Avatar name={c.title} id={c.id} size={48} group={c.type === 'GROUP'} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={`truncate ${c.unread ? 'font-semibold' : 'font-medium'}`}>{c.title}</span>
                    <span className={`shrink-0 text-xs ${c.unread ? 'font-medium text-green-600' : 'text-slate-400'}`}>{listTime(c.lastMessageAt)}</span>
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1 text-sm text-slate-500">
                      {c.lastMessage?.mine && <Ticks status={c.lastMessage.status} />}
                      <span className={`truncate ${c.lastMessage?.deleted ? 'italic' : ''}`}>
                        {c.lastMessage ? `${c.lastMessage.mine ? (c.type === 'GROUP' && c.lastMessage.kind === 'TEXT' ? 'You: ' : '') : c.lastMessage.senderName ? `${c.lastMessage.senderName}: ` : ''}${c.lastMessage.text}` : 'No messages yet'}
                      </span>
                    </span>
                    {c.unread > 0 && <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-green-500 px-1.5 text-xs font-semibold text-white">{c.unread}</span>}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {convs && convs.length === 0 && chatOn && <li className="px-6 py-8 text-center text-sm text-slate-400">No chats yet. Tap the new chat button to message a colleague or create a group.</li>}
        </ul>
      </aside>

      <section className={`${mobile === 'list' ? 'hidden md:flex' : 'flex'} min-w-0 flex-1`}>
        {sel === ANN && <AnnouncementsPane onBack={back} onRead={loadAnn} />}
        {sel && sel !== ANN && current && <ChatPane key={sel} summary={current} onBack={back} onChanged={loadConvs} onLeft={left} />}
        {(!sel || (sel !== ANN && !current)) && (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 bg-slate-50 text-center text-slate-400">
            <MessageSquarePlus size={40} /><p className="text-sm">Select a chat or start a new one</p>
          </div>
        )}
      </section>

      {newChat && <NewChatModal onClose={() => setNewChat(false)} onOpen={async (id) => { setNewChat(false); await loadConvs(); open(id); }} />}
    </div>
  );
}
