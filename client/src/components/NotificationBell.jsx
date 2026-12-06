import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { api } from '../lib/api.js';

const ago = (d) => {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
};

export default function NotificationBell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const [items, setItems] = useState([]);

  const refreshCount = useCallback(() => api('/notifications/unread-count').then((d) => setCount(d.count)).catch(() => { }), []);
  const loadItems = useCallback(() => api('/notifications?limit=15').then(setItems).catch(() => { }), []);

  useEffect(() => { refreshCount(); const t = setInterval(refreshCount, 60000); return () => clearInterval(t); }, [refreshCount]);
  useEffect(() => { if (open) loadItems(); }, [open, loadItems]);

  const openItem = async (n) => {
    if (!n.readAt) { await api(`/notifications/${n.id}/read`, { method: 'POST' }).catch(() => { }); refreshCount(); }
    setOpen(false);
    if (n.link) navigate(n.link);
  };
  const readAll = async () => { await api('/notifications/read-all', { method: 'POST' }).catch(() => { }); setCount(0); loadItems(); };

  return (
    <div className="relative">
      <button onClick={() => setOpen((o) => !o)} className="relative rounded-xl border border-ink-200 bg-white p-2 text-ink-600 transition hover:bg-ink-50 hover:text-ink-900" aria-label="Notifications">
        <Bell className="h-4 w-4" />
        {count > 0 && <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white">{count > 9 ? '9+' : count}</span>}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-40 mt-2 w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-pop animate-fade-up">
            <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
              <span className="text-sm font-semibold text-ink-900">Notifications</span>
              {count > 0 && <button onClick={readAll} className="text-xs font-medium text-brand-600 hover:text-brand-800">Mark all read</button>}
            </div>
            <ul className="max-h-96 overflow-y-auto divide-y divide-ink-100">
              {items.length === 0 && <li className="px-4 py-8 text-center text-sm text-ink-400">No notifications yet.</li>}
              {items.map((n) => (
                <li key={n.id}>
                  <button onClick={() => openItem(n)} className={`block w-full px-4 py-3 text-left transition hover:bg-ink-50 ${n.readAt ? '' : 'bg-brand-50/40'}`}>
                    <div className="flex items-start justify-between gap-3">
                      <p className={`flex items-center gap-2 text-sm ${n.readAt ? 'text-ink-600' : 'font-medium text-ink-900'}`}>
                        {!n.readAt && <span className="h-2 w-2 shrink-0 rounded-full bg-brand-600" />}
                        <span>{n.title}</span>
                      </p>
                      <span className="shrink-0 text-xs text-ink-400">{ago(n.createdAt)}</span>
                    </div>
                    {n.body && <p className="mt-0.5 text-xs text-ink-500">{n.body}</p>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
