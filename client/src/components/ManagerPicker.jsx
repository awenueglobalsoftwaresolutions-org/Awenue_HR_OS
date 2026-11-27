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
      <div className="flex items-center justify-between rounded-lg border border-slate-300 px-3 py-2 text-sm">
        <span>{fullName(value)} <span className="text-slate-400">{value.employeeCode}</span></span>
        <button type="button" onClick={() => onChange(null)} className="rounded p-0.5 text-slate-400 hover:bg-slate-100" aria-label="Clear manager"><X size={14} /></button>
      </div>
    );
  }
  return (
    <div className="relative">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a name or ID…" className={inputCls} />
      {results.length > 0 && (
        <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
          {results.map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => { onChange(e); setQ(''); setResults([]); }} className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50">
                {fullName(e)} <span className="text-slate-400">{e.employeeCode}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
