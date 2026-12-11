import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, LogIn, LogOut, Plane, Sun } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { inputCls, fmtDate } from '../../lib/constants.js';
import { monthISO, todayISO } from '../../lib/dates.js';
import UnlinkedEmployeeNotice from '../../components/common/UnlinkedEmployeeNotice.jsx';

// Status look: one place for colour, label and icon so the calendar, legend and day sheet always agree.
const STATUS = {
  PRESENT: { label: 'Present', cell: 'bg-emerald-50 border-emerald-200', dot: 'bg-emerald-500', text: 'text-emerald-700' },
  HALF_DAY: { label: 'Half day', cell: 'bg-amber-50 border-amber-200', dot: 'bg-amber-500', text: 'text-amber-700' },
  ABSENT: { label: 'Absent', cell: 'bg-rose-50 border-rose-200', dot: 'bg-rose-500', text: 'text-rose-700' },
  LEAVE: { label: 'On leave', cell: 'bg-sky-50 border-sky-200', dot: 'bg-sky-500', text: 'text-sky-700' },
  HOLIDAY: { label: 'Holiday', cell: 'bg-brand-50 border-brand-200', dot: 'bg-brand-500', text: 'text-brand-700' },
  WEEKEND: { label: 'Week off', cell: 'bg-slate-50 border-slate-200', dot: 'bg-slate-300', text: 'text-slate-500' },
};
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const shift = (ym, n) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const hm = (iso, tz) => (iso ? new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: tz }) : null);
const dur = (m) => (m == null ? null : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`);
const inRange = (date, from, to) => date >= from && date <= to;

// ---------- right rail
function PunchCard({ today, tz, onChanged }) {
  const toast = useToast();
  const [now, setNow] = useState(() => new Date());
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const rec = today?.record;
  const inNow = !!rec?.checkIn && !rec?.checkOut;
  const done = !!rec?.checkIn && !!rec?.checkOut;
  const punch = async (kind) => {
    setBusy(true);
    try { await api(`/attendance/${kind}`, { method: 'POST', body: {} }); toast.success(kind === 'check-in' ? 'Checked in' : 'Checked out'); onChanged(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const state = done ? { text: `Day complete · ${dur(rec.workedMinutes)}`, tone: 'text-emerald-700 bg-emerald-50' }
    : inNow ? { text: `Working since ${hm(rec.checkIn, tz)}`, tone: 'text-brand-700 bg-brand-50' }
    : { text: 'Not checked in', tone: 'text-slate-600 bg-slate-100' };
  return (
    <section className="card overflow-hidden">
      <div className="bg-brand-gradient px-5 py-5 text-white">
        <p className="text-xs font-medium uppercase tracking-wider text-brand-100">Punch</p>
        <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight">{now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: tz })}</p>
        <p className="text-xs text-brand-100">{now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz })}</p>
      </div>
      <div className="space-y-4 p-5">
        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${state.tone}`}>{state.text}</span>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-lg bg-slate-50 p-3"><dt className="text-xs text-slate-500">In</dt><dd className="mt-0.5 font-semibold tabular-nums">{hm(rec?.checkIn, tz) ?? '—'}</dd></div>
          <div className="rounded-lg bg-slate-50 p-3"><dt className="text-xs text-slate-500">Out</dt><dd className="mt-0.5 font-semibold tabular-nums">{hm(rec?.checkOut, tz) ?? '—'}</dd></div>
        </dl>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => punch('check-in')} disabled={busy || !!rec?.checkIn} className="btn btn-success"><LogIn size={16} /> In</button>
          <button onClick={() => punch('check-out')} disabled={busy || !inNow} className="btn btn-secondary"><LogOut size={16} /> Out</button>
        </div>
        {rec?.source === 'HR_MANUAL' && <p className="text-xs text-slate-500">Today was recorded by HR.</p>}
      </div>
    </section>
  );
}

function HolidayCard({ holidays, today }) {
  const upcoming = holidays.filter((h) => h.date.slice(0, 10) >= today).slice(0, 5);
  return (
    <section className="card p-5">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800"><Sun size={15} className="text-brand-600" /> Holidays</h2>
      {upcoming.length === 0 ? <p className="py-3 text-center text-sm text-slate-400">No more holidays this year.</p> : (
        <ul className="divide-y divide-slate-100">
          {upcoming.map((h) => (
            <li key={h.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span className="min-w-0"><span className="block truncate font-medium text-slate-700">{h.name}</span>{h.isOptional && <span className="text-[11px] text-slate-400">Optional</span>}</span>
              <span className="shrink-0 text-xs tabular-nums text-slate-500">{fmtDate(h.date)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const LEAVE_STYLE = { PENDING: 'bg-amber-50 text-amber-700', APPROVED: 'bg-emerald-50 text-emerald-700', REJECTED: 'bg-rose-50 text-rose-700', CANCELLED: 'bg-slate-100 text-slate-500' };
function LeaveCard({ leaves, canApply }) {
  return (
    <section className="card p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Plane size={15} className="text-sky-600" /> My leave</h2>
        {canApply && <Link to="/leave" className="text-xs font-medium text-brand-700 hover:underline">Apply</Link>}
      </div>
      {leaves === null ? <p className="loading py-2 text-sm">Loading…</p> : leaves.length === 0 ? <p className="py-3 text-center text-sm text-slate-400">No leave requests yet.</p> : (
        <ul className="space-y-2">
          {leaves.map((l) => (
            <li key={l.id} className="rounded-lg border border-slate-200 p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate font-medium text-slate-800">{l.leaveType.name}</span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${LEAVE_STYLE[l.status]}`}>{l.status.charAt(0) + l.status.slice(1).toLowerCase()}</span>
              </div>
              <p className="mt-1 text-xs tabular-nums text-slate-500">{fmtDate(l.startDate)}{l.startDate !== l.endDate && ` – ${fmtDate(l.endDate)}`} · {l.days} day{l.days === 1 ? '' : 's'}{l.halfDay && ' (half)'}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------- day sheet
function DaySheet({ day, info, holidayName, leaveName, tz, onClose, onCorrect }) {
  const s = STATUS[day.status] ?? { label: 'No record' };
  const label = new Date(`${day.date}T00:00:00Z`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const isPast = day.date < todayISO();
  const correctable = isPast && day.status && !['WEEKEND', 'HOLIDAY'].includes(day.status);
  return (
    <Modal title={label} onClose={onClose} size="sm">
      <div className="space-y-4">
        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${s.text ?? ''} ${s.cell ?? 'bg-slate-100'}`}>{s.label ?? 'Not recorded'}</span>
        {holidayName && <p className="text-sm text-brand-700">{holidayName}</p>}
        {leaveName && <p className="text-sm text-sky-700">{leaveName}</p>}
        <dl className="grid grid-cols-3 gap-3 text-center text-sm">
          <div className="rounded-lg bg-slate-50 p-3"><dt className="text-xs text-slate-500">In</dt><dd className="mt-0.5 font-semibold tabular-nums">{hm(info?.checkIn, tz) ?? '—'}</dd></div>
          <div className="rounded-lg bg-slate-50 p-3"><dt className="text-xs text-slate-500">Out</dt><dd className="mt-0.5 font-semibold tabular-nums">{hm(info?.checkOut, tz) ?? '—'}</dd></div>
          <div className="rounded-lg bg-slate-50 p-3"><dt className="text-xs text-slate-500">Worked</dt><dd className="mt-0.5 font-semibold tabular-nums">{dur(info?.workedMinutes) ?? '—'}</dd></div>
        </dl>
        {info?.source === 'CORRECTION' && <p className="text-xs text-slate-500">This day was corrected and approved.</p>}
        {correctable && <button onClick={() => onCorrect(day.date)} className="btn btn-secondary w-full">Request a correction</button>}
      </div>
    </Modal>
  );
}

function CorrectionDialog({ date, onClose, onDone }) {
  const toast = useToast();
  const [v, setV] = useState({ requestedCheckIn: '09:00', requestedCheckOut: '18:00', reason: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await api('/attendance/corrections', { method: 'POST', body: { date, requestedCheckIn: v.requestedCheckIn || null, requestedCheckOut: v.requestedCheckOut || null, reason: v.reason.trim() } });
      toast.success('Correction sent to your manager'); onDone();
    } catch (err) { setError(err.details?.map((d) => d.message).join('; ') || err.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={`Correction · ${fmtDate(date)}`} onClose={onClose} size="sm">
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">In</span><input type="time" value={v.requestedCheckIn} onChange={(e) => setV({ ...v, requestedCheckIn: e.target.value })} className={inputCls} /></label>
          <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Out</span><input type="time" value={v.requestedCheckOut} onChange={(e) => setV({ ...v, requestedCheckOut: e.target.value })} className={inputCls} /></label>
        </div>
        <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Reason</span><textarea required minLength={5} maxLength={500} rows={3} value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} className={inputCls} placeholder="What happened?" /></label>
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button><button disabled={busy} className="btn btn-primary">{busy ? 'Sending…' : 'Send request'}</button></div>
      </form>
    </Modal>
  );
}

// ---------- calendar
function Calendar({ month, days, holidayNames, leaveNames, infoByDate, tz, onPick }) {
  const first = days[0];
  const lead = first ? (new Date(`${first.date}T00:00:00Z`).getUTCDay() + 6) % 7 : 0; // Monday-first
  const today = todayISO();
  return (
    <div className="card overflow-hidden">
      <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50/70 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        {WEEK.map((w) => <div key={w} className="py-1.5">{w}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-px bg-slate-100">
        {Array.from({ length: lead }).map((_, i) => <div key={`b${i}`} className="min-h-[3.75rem] bg-slate-50/50 sm:min-h-[4.5rem]" aria-hidden="true" />)}
        {days.map((d) => {
          const s = STATUS[d.status] ?? null;
          const info = infoByDate[d.date];
          const isToday = d.date === today;
          const future = d.date > today;
          const dayNo = Number(d.date.slice(8, 10));
          const name = holidayNames[d.date] ?? leaveNames[d.date];
          return (
            <button key={d.date} onClick={() => onPick(d)} aria-label={`${fmtDate(d.date)}${s ? `, ${s.label}` : ''}`}
              className={`group relative flex min-h-[3.75rem] flex-col bg-white p-1.5 text-left transition-colors hover:bg-brand-50/40 focus-visible:z-10 sm:min-h-[4.5rem] ${future ? 'text-slate-400' : ''}`}>
              <span className="flex items-center justify-between">
                <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${isToday ? 'bg-brand-600 text-white' : 'text-slate-700'}`}>{dayNo}</span>
                {s && <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />}
              </span>
              {s && <span className={`mt-0.5 truncate text-[10px] font-medium leading-tight ${s.text}`}>{s.label}</span>}
              {name && <span className="truncate text-[10px] leading-tight text-slate-500">{name}</span>}
              {info?.checkIn && <span className="mt-auto truncate text-[10px] tabular-nums leading-tight text-slate-600">{hm(info.checkIn, tz)}{info.checkOut ? `–${hm(info.checkOut, tz)}` : ''}</span>}
              {info?.workedMinutes != null && <span className="truncate text-[9px] leading-tight text-slate-400">{dur(info.workedMinutes)}</span>}
              {s && <span className={`absolute inset-x-0 bottom-0 h-0.5 ${s.dot} opacity-60`} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------- page
export default function MyAttendance() {
  const toast = useToast();
  const { user, can } = useAuth();
  const [month, setMonth] = useState(monthISO());
  const [data, setData] = useState(null);
  const [today, setToday] = useState(null);
  const [holidays, setHolidays] = useState([]);
  const [leaves, setLeaves] = useState(null);
  const [pick, setPick] = useState(null);
  const [correct, setCorrect] = useState(null);

  const linked = !!user?.employeeId;
  const tz = data?.timezone ?? today?.timezone;
  const loadMonth = useCallback(() => { if (linked) api(`/attendance/my-month?month=${month}`).then(setData).catch((e) => toast.error(e.message)); }, [month, linked]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadToday = useCallback(() => { if (linked) api('/attendance/today').then(setToday).catch(() => {}); }, [linked]);
  useEffect(() => { loadMonth(); }, [loadMonth]);
  useEffect(() => { loadToday(); }, [loadToday]);
  useEffect(() => {
    if (!linked || !can('leave.self')) return;
    api(`/leave/holidays?year=${month.slice(0, 4)}`).then(setHolidays).catch(() => {});
    api('/leave/requests?scope=mine&limit=30').then((d) => setLeaves(d.items)).catch(() => setLeaves([]));
  }, [month, can, linked]);

  if (!linked) return <UnlinkedEmployeeNotice feature="attendance tracking" />;

  const refresh = () => { loadMonth(); loadToday(); };
  const holidayNames = useMemo(() => Object.fromEntries(holidays.map((h) => [h.date.slice(0, 10), h.name])), [holidays]);
  const leaveNames = useMemo(() => {
    const out = {};
    for (const l of leaves ?? []) {
      if (!['APPROVED', 'PENDING'].includes(l.status)) continue;
      for (const d of (data?.days ?? []).map((x) => x.date)) if (inRange(d, l.startDate.slice(0, 10), l.endDate.slice(0, 10))) out[d] = `${l.leaveType.name}${l.status === 'PENDING' ? ' (pending)' : ''}`;
    }
    return out;
  }, [leaves, data]);
  const infoByDate = useMemo(() => Object.fromEntries((data?.days ?? []).map((d) => [d.date, d])), [data]);
  const s = data?.summary;
  const monthLabel = new Date(`${month}-01T00:00:00Z`).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button onClick={() => setMonth(shift(month, -1))} className="icon-btn" aria-label="Previous month"><ChevronLeft size={18} /></button>
            <h2 className="min-w-[10rem] text-center text-lg font-semibold tracking-tight">{monthLabel}</h2>
            <button onClick={() => setMonth(shift(month, 1))} disabled={month >= monthISO()} className="icon-btn disabled:opacity-40" aria-label="Next month"><ChevronRight size={18} /></button>
            <button onClick={() => setMonth(monthISO())} className="btn btn-secondary btn-sm ml-2">Today</button>
          </div>
          <div className="hidden items-center gap-3 text-xs text-slate-500 sm:flex">
            {Object.entries(STATUS).map(([k, v]) => <span key={k} className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${v.dot}`} />{v.label}</span>)}
          </div>
        </div>

        {s && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[['Present', s.present, 'text-emerald-700'], ['Late', s.late ?? 0, 'text-amber-700'], ['Absent', s.absent, 'text-rose-700'], ['Worked', dur(s.workedMinutes) ?? '0h 00m', 'text-slate-900']].map(([l, v, c]) => (
              <div key={l} className="card px-3.5 py-2.5"><p className="text-xs text-slate-500">{l}</p><p className={`mt-0.5 text-lg font-semibold tabular-nums ${c}`}>{v}</p></div>
            ))}
          </div>
        )}

        {!data ? <div className="card h-96 animate-pulse bg-slate-100/60" aria-busy="true" /> : (
          <Calendar month={month} days={data.days} holidayNames={holidayNames} leaveNames={leaveNames} infoByDate={infoByDate} tz={tz} onPick={setPick} />
        )}
        <p className="text-xs text-slate-400">Tap a day for its times. Corrections can be requested for past working days.</p>
      </div>

      <aside className="space-y-5 xl:sticky xl:top-4 xl:self-start">
        {today && <PunchCard today={today} tz={tz} onChanged={refresh} />}
        {can('leave.self') && <HolidayCard holidays={holidays} today={todayISO()} />}
        {can('leave.self') && <LeaveCard leaves={leaves} canApply={can('leave.self')} />}
      </aside>

      {pick && (
        <DaySheet day={pick} info={infoByDate[pick.date]} holidayName={holidayNames[pick.date]} leaveName={leaveNames[pick.date]} tz={tz}
          onClose={() => setPick(null)} onCorrect={(d) => { setPick(null); setCorrect(d); }} />
      )}
      {correct && <CorrectionDialog date={correct} onClose={() => setCorrect(null)} onDone={() => { setCorrect(null); refresh(); }} />}
    </div>
  );
}
