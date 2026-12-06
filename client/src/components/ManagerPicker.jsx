import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../lib/api.js';
import { fullName, inputCls } from '../lib/constants.js';

// Search-as-you-type picker for active employees. value = employee object or null.
export default function ManagerPicker({ value, onChange, excludeId }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);

  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return undefined; }
    const t = setTimeout(() => {
      api(`/employees?status=active&limit=8&q=${encodeURIComponent(q)}`)
        .then((d) => setResults(d.items.filter((e) => e.id !== excludeId))).catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q, excludeId]);

  if (value) {
    return (
      <div className="flex items-center justify-between rounded-xl border border-ink-200 bg-white px-3 py-2 text-sm">
        <span className="font-medium text-ink-900">{fullName(value)} <span className="text-ink-400">{value.employeeCode}</span></span>
        <button type="button" onClick={() => onChange(null)} className="rounded p-0.5 text-ink-400 hover:bg-ink-100" aria-label="Clear manager"><X size={14} /></button>
      </div>
    );
  }
  return (
    <div className="relative">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a name or ID…" className={inputCls} />
      {results.length > 0 && (
        <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-2xl border border-ink-100 bg-white p-1.5 shadow-pop">
          {results.map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => { onChange(e); setQ(''); setResults([]); }} className="block w-full rounded-xl px-3 py-2 text-left text-sm text-ink-700 hover:bg-brand-50 hover:text-brand-800">
                {fullName(e)} <span className="text-ink-400">{e.employeeCode}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
