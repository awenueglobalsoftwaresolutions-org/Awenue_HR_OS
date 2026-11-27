// Pure attendance rules (no database): month ranges, status derivation, summaries.
import { DAY, iso } from '../leave/leave.dates.js';

export const CODES = { PRESENT: 'P', HALF_DAY: 'HD', ABSENT: 'A', LEAVE: 'L', HOLIDAY: 'HOL', WEEKEND: 'W' };

export function monthRange(month) {
  const [year, m] = month.split('-').map(Number);
  const from = new Date(Date.UTC(year, m - 1, 1));
  const to = new Date(Date.UTC(year, m, 0));
  return { from, to, days: to.getUTCDate(), year, month: m };
}

// Worked less than half the standard day => half day.
export const deriveStatus = (workedMinutes, standardHours) => (workedMinutes != null && workedMinutes < standardHours * 30 ? 'HALF_DAY' : 'PRESENT');

// Status of one calendar day. A stored record always wins; otherwise it is derived.
export function dayStatus({ date, weekday, record, holidays, leave, workingDays, todayISO, joiningISO, scheduledOff = new Set() }) {
  if (record) return record.status;
  if (joiningISO && date < joiningISO) return null;
  if (holidays.has(date)) return 'HOLIDAY';
  if (scheduledOff.has(date)) return 'WEEKEND';
  if (!workingDays.includes(weekday)) return 'WEEKEND';
  if (leave.has(date)) return 'LEAVE';
  if (date > todayISO) return null;
  return 'ABSENT';
}

// records: Map('YYYY-MM-DD' -> record)
export function buildDays({ month, records, holidays, leave, workingDays, todayISO, joiningISO, scheduledOff = new Set() }) {
  const { from, days } = monthRange(month);
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(from.getTime() + i * DAY);
    const date = iso(d);
    const record = records.get(date) ?? null;
    return { date, weekday: d.getUTCDay(), record, status: dayStatus({ date, weekday: d.getUTCDay(), record, holidays, leave, workingDays, todayISO, joiningISO, scheduledOff }) };
  });
}

export function summarize(days, todayISO) {
  const s = { present: 0, halfDay: 0, absent: 0, leave: 0, holidays: 0, weekOffs: 0, workedMinutes: 0, missingCheckout: 0 };
  for (const d of days) {
    if (d.status === 'PRESENT') s.present += 1;
    else if (d.status === 'HALF_DAY') s.halfDay += 1;
    else if (d.status === 'ABSENT') s.absent += 1;
    else if (d.status === 'LEAVE') s.leave += 1;
    else if (d.status === 'HOLIDAY') s.holidays += 1;
    else if (d.status === 'WEEKEND') s.weekOffs += 1;
    if (d.record?.workedMinutes) s.workedMinutes += d.record.workedMinutes;
    if (d.record?.checkIn && !d.record.checkOut && d.date < todayISO) s.missingCheckout += 1;
  }
  return s;
}
