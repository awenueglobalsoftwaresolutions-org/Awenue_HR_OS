import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Users } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { fmtDate, fullName } from '../../lib/constants.js';
import { monthISO, todayISO } from '../../lib/dates.js';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const shift = (ym, n) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const lastDay = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };

// Who is away on each day of the month: the shared calendar managers use to plan cover.
export default function TeamCalendar() {
  const { can } = useAuth();
  const toast = useToast();
  const [month, setMonth] = useState(monthISO());
  const [leaves, setLeaves] = useState(null);
  const [open, setOpen] = useState(null);
  const scope = can('leave.manage') ? 'all' : 'team';

  useEffect(() => {
    setLeaves(null);
    api(`/leave/requests?scope=${scope}&status=APPROVED&from=${month}-01&to=${lastDay(month)}&limit=200`)
      .then((d) => setLeaves(d.items)).catch((e) => { toast.error(e.message); setLeaves([]); });
  }, [month, scope]); // eslint-disable-line react-hooks/exhaustive-deps

  // Expand each approved request into the days it covers, inside this month.
  const byDay = useMemo(() => {
    const map = {};
    for (const l of leaves ?? []) {
      const from = l.startDate.slice(0, 10); const to = l.endDate.slice(0, 10);
      for (let t = Date.parse(from); t <= Date.parse(to); t += 864e5) {
        const d = new Date(t).toISOString().slice(0, 10);
        if (d.slice(0, 7) !== month) continue;
        (map[d] ??= []).push({ id: l.id, name: fullName(l.employee), type: l.leaveType.name, half: l.halfDay });
      }
    }
    return map;
  }, [leaves, month]);

  const first = `${month}-01`;
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const days = Array.from({ length: Number(lastDay(month).slice(8)) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const today = todayISO();
  const label = new Date(`${first}T00:00:00Z`).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const peak = Math.max(0, ...Object.values(byDay).map((v) => v.length));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button onClick={() => setMonth(shift(month, -1))} className="icon-btn" aria-label="Previous month"><ChevronLeft size={18} /></button>
          <h2 className="min-w-[10rem] text-center text-lg font-semibold tracking-tight">{label}</h2>
          <button onClick={() => setMonth(shift(month, 1))} className="icon-btn" aria-label="Next month"><ChevronRight size={18} /></button>
          <button onClick={() => setMonth(monthISO())} className="btn btn-secondary btn-sm ml-2">Today</button>
        </div>
        <p className="flex items-center gap-1.5 text-xs text-slate-500"><Users size={13} /> {scope === 'all' ? 'Whole company' : 'Your team'} · busiest day: {peak} away</p>
      </div>

      <div className="card overflow-hidden">
        <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50/70 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {WEEK.map((w) => <div key={w} className="py-1.5">{w}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-px bg-slate-100">
          {Array.from({ length: lead }).map((_, i) => <div key={`b${i}`} className="min-h-[3.75rem] bg-slate-50/50 sm:min-h-[4.5rem]" aria-hidden="true" />)}
          {days.map((d) => {
            const who = byDay[d] ?? [];
            const isToday = d === today;
            return (
              <button key={d} onClick={() => who.length && setOpen({ d, who })} disabled={!who.length}
                className={`flex min-h-[3.75rem] flex-col bg-white p-1.5 text-left transition-colors sm:min-h-[4.5rem] ${who.length ? 'hover:bg-brand-50/40' : 'cursor-default'}`}>
                <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${isToday ? 'bg-brand-600 text-white' : 'text-slate-700'}`}>{Number(d.slice(8))}</span>
                <div className="mt-0.5 flex flex-wrap gap-0.5">
                  {who.slice(0, 3).map((w) => (
                    <span key={`${w.id}-${w.name}`} className="max-w-full truncate rounded bg-sky-50 px-1 py-0.5 text-[10px] font-medium leading-none text-sky-700">{w.name.split(' ')[0]}</span>
                  ))}
                  {who.length > 3 && <span className="text-[10px] leading-none text-slate-500">+{who.length - 3}</span>}
                </div>
              </button>
            );
          })}
        </div>
      </div>
      {leaves && leaves.length === 0 && <p className="text-center text-sm text-slate-400">No approved leave this month.</p>}

      {open && (
        <Modal title={`Away on ${fmtDate(open.d)}`} onClose={() => setOpen(null)} size="sm">
          <ul className="divide-y divide-slate-100">
            {open.who.map((w) => (
              <li key={`${w.id}-${w.name}`} className="flex items-center justify-between py-2.5 text-sm">
                <span className="font-medium text-slate-800">{w.name}</span>
                <span className="text-xs text-slate-500">{w.type}{w.half ? ' · half day' : ''}</span>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </div>
  );
}
