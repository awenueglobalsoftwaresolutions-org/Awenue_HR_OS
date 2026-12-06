import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerDownLeft, Search, User } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { MODULES, canOpen } from '../config/modules.js';
import { fullName } from '../lib/constants.js';

// Command-palette style search (Ctrl/Cmd + K): jump to any module you can use, or find an employee.
export default function GlobalSearch({ onClose }) {
  const navigate = useNavigate();
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const [people, setPeople] = useState([]);
  const [index, setIndex] = useState(0);
  const listRef = useRef(null);

  const modules = useMemo(() => {
    const all = [{ key: 'home', name: 'Home', icon: MODULES[0].icon, path: '/' },
      ...MODULES.filter((m) => m.status === 'available' && m.key !== 'dashboard' && canOpen(m, can)).map((m) => ({ key: m.key, name: m.name, icon: m.icon, path: m.path ?? `/m/${m.key}` }))];
    const needle = q.trim().toLowerCase();
    return needle ? all.filter((m) => m.name.toLowerCase().includes(needle)) : all;
  }, [q, can]);

  useEffect(() => {
    if (!can('employees.read') || q.trim().length < 2) { setPeople([]); return undefined; }
    const t = setTimeout(() => api(`/employees?limit=5&q=${encodeURIComponent(q.trim())}`).then((d) => setPeople(d.items)).catch(() => setPeople([])), 200);
    return () => clearTimeout(t);
  }, [q, can]);

  const results = [
    ...modules.map((m) => ({ id: `m-${m.key}`, label: m.name, hint: 'Go to', icon: m.icon, path: m.path })),
    ...people.map((e) => ({ id: `e-${e.id}`, label: fullName(e), hint: `${e.employeeCode}${e.department ? ` · ${e.department.name}` : ''}`, icon: User, path: `/employees/${e.id}` })),
  ];
  useEffect(() => { setIndex(0); }, [q, people.length]);
  useEffect(() => { listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' }); }, [index]);

  const go = (r) => { onClose(); navigate(r.path); };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setIndex((i) => Math.min(i + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter' && results[index]) { e.preventDefault(); go(results[index]); }
    else if (e.key === 'Escape') onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-ink-900/40 p-4 pt-[12vh] backdrop-blur-[1px] animate-fade-in" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Search" className="w-full max-w-xl overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-pop animate-pop-in">
        <div className="flex items-center gap-3 border-b border-ink-100 px-4">
          <Search className="h-4 w-4 text-ink-400" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder={can('employees.read') ? 'Search modules or employees…' : 'Search modules…'}
            className="h-14 flex-1 bg-transparent text-sm text-ink-900 outline-none placeholder:text-ink-400" aria-label="Search" />
          <kbd className="hidden rounded-md border border-ink-200 px-1.5 py-0.5 text-[11px] text-ink-400 sm:block">Esc</kbd>
        </div>
        <ul ref={listRef} className="max-h-80 overflow-y-auto p-2" role="listbox">
          {results.length === 0 && <li className="px-4 py-8 text-center text-sm text-ink-400">Nothing matches “{q}”.</li>}
          {results.map((r, i) => (
            <li key={r.id} role="option" aria-selected={i === index} data-active={i === index}>
              <button onClick={() => go(r)} onMouseEnter={() => setIndex(i)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${i === index ? 'bg-brand-50 text-brand-800' : 'text-ink-700'}`}>
                <r.icon className="h-[18px] w-[18px] shrink-0" />
                <span className="min-w-0 flex-1 truncate">{r.label}</span>
                <span className="shrink-0 text-xs text-ink-400">{r.hint}</span>
                {i === index && <CornerDownLeft className="h-3.5 w-3.5 shrink-0" />}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
