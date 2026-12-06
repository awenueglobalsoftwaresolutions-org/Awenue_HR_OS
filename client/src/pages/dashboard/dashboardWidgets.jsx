import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowRight, ArrowUp, Eye, EyeOff, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { Modal } from '../../components/ui/Modal.jsx';

export const TONES = {
  brand: 'bg-brand-50 text-brand-600 ring-1 ring-brand-100',
  green: 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70',
  amber: 'bg-amber-50 text-amber-600 ring-1 ring-amber-200/70',
  sky: 'bg-sky-50 text-sky-600 ring-1 ring-sky-200/70',
  red: 'bg-red-50 text-red-600 ring-1 ring-red-200/70',
  violet: 'bg-violet-50 text-violet-600 ring-1 ring-violet-200/70',
};

export function KpiCard({ to, icon: Icon, tone = 'brand', label, value, hint, badge }) {
  const body = (
    <div className={`rounded-2xl border border-ink-100 bg-white p-5 shadow-card ${to ? 'group transition duration-200 hover:-translate-y-0.5 hover:shadow-card-hover' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${TONES[tone] ?? TONES.brand}`}>
          <Icon className="h-5 w-5" />
        </span>
        <div className="flex items-center gap-1.5">
          {badge}
          {to && <ArrowRight className="h-4 w-4 text-ink-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />}
        </div>
      </div>
      <p className="mt-4 text-sm font-medium text-ink-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums tracking-tight text-ink-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-500">{hint}</p>}
    </div>
  );
  return to ? <Link to={to} className="block">{body}</Link> : body;
}

export function DashboardPanel({ title, subtitle, actionTo, actionLabel = 'View all →', headerExtra, children, className = '' }) {
  return (
    <section className={`rounded-2xl border border-ink-100 bg-white p-5 shadow-card ${className}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold text-ink-900">{title}</h2>
          {subtitle && <p className="text-xs text-ink-500">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          {headerExtra}
          {actionTo && (
            <Link to={actionTo} className="text-sm font-medium text-brand-600 hover:text-brand-800">
              {actionLabel}
            </Link>
          )}
        </div>
      </div>
      {children}
    </section>
  );
}

export function useDashboardPrefs(storageKey, defaults) {
  const [sections, setSections] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
      if (Array.isArray(saved) && saved.length) {
        const byId = Object.fromEntries(defaults.map((d) => [d.id, d]));
        const merged = saved.filter((s) => byId[s.id]).map((s) => ({ ...byId[s.id], visible: s.visible !== false }));
        const missing = defaults.filter((d) => !merged.some((m) => m.id === d.id));
        return [...merged, ...missing];
      }
    } catch { /* ignore storage errors */ }
    return defaults;
  });

  const save = (next) => {
    setSections(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next.map(({ id, visible }) => ({ id, visible }))));
    } catch { /* ignore */ }
  };

  const reset = () => {
    setSections(defaults);
    try { localStorage.removeItem(storageKey); } catch { /* ignore */ }
  };

  return { sections, save, reset };
}

export function CustomizeModal({ sections, onSave, onReset, onClose }) {
  const [draft, setDraft] = useState(sections);

  const move = (idx, dir) => {
    const next = [...draft];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setDraft(next);
  };

  const toggle = (id) => {
    setDraft((d) => d.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s)));
  };

  return (
    <Modal title="Customize dashboard" onClose={onClose} size="md">
      <div className="space-y-4">
        <p className="text-xs leading-relaxed text-ink-500">
          Show, hide, or reorder sections for your workspace. Changes are saved automatically for this view.
        </p>
        <ul className="divide-y divide-ink-100 rounded-2xl border border-ink-100 bg-white">
          {draft.map((s, idx) => (
            <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className={`font-medium ${s.visible ? 'text-ink-900' : 'text-ink-400 line-through'}`}>{s.label}</p>
                {s.description && <p className="truncate text-xs text-ink-400">{s.description}</p>}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => move(idx, -1)}
                  className="icon-btn h-8 w-8 disabled:opacity-30"
                  aria-label={`Move ${s.label} up`}
                  title="Move up"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === draft.length - 1}
                  onClick={() => move(idx, 1)}
                  className="icon-btn h-8 w-8 disabled:opacity-30"
                  aria-label={`Move ${s.label} down`}
                  title="Move down"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => toggle(s.id)}
                  className={`btn btn-sm ${s.visible ? 'btn-outline' : 'btn-ghost text-ink-400'}`}
                  aria-label={s.visible ? `Hide ${s.label}` : `Show ${s.label}`}
                >
                  {s.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  {s.visible ? 'Shown' : 'Hidden'}
                </button>
              </div>
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between border-t border-ink-100 pt-4">
          <button
            type="button"
            onClick={() => { onReset(); onClose(); }}
            className="btn btn-ghost btn-sm text-ink-500"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset default
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="btn btn-ghost">Cancel</button>
            <button
              type="button"
              onClick={() => { onSave(draft); onClose(); }}
              className="btn btn-primary"
            >
              <SlidersHorizontal className="h-4 w-4" /> Save layout
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
