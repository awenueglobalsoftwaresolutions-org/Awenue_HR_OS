const STYLE = {
  PRESENT: 'bg-green-50 text-green-700', HALF_DAY: 'bg-amber-50 text-amber-700', ABSENT: 'bg-red-50 text-red-700',
  LEAVE: 'bg-sky-50 text-sky-700', HOLIDAY: 'bg-violet-50 text-violet-700', WEEKEND: 'bg-slate-100 text-slate-500',
};
const LABEL = { PRESENT: 'Present', HALF_DAY: 'Half day', ABSENT: 'Absent', LEAVE: 'Leave', HOLIDAY: 'Holiday', WEEKEND: 'Week off' };

export function StatusPill({ status }) {
  if (!status) return <span className="text-xs text-slate-300">—</span>;
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STYLE[status] ?? ''}`}>{LABEL[status] ?? status}</span>;
}

// Time of an instant in the company timezone (falls back to the browser if unknown).
export function hm(value, tz) {
  if (!value) return '—';
  try { return new Date(value).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', ...(tz && { timeZone: tz }) }); } catch { return '—'; }
}
export const fmtMinutes = (m) => (m == null ? '—' : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`);
