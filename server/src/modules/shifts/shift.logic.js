// Pure shift rules (no database).
import { minutesBetween, zonedToUtc } from '../attendance/attendance.time.js';
import { DAY } from '../leave/leave.dates.js';

// Minutes late for a check-in. On time (within grace) => 0.
export function lateMinutesFor(now, shift, dateISO, tz) {
  const start = zonedToUtc(dateISO, shift.startTime, tz);
  const threshold = start.getTime() + shift.graceMinutes * 60000;
  return now.getTime() > threshold ? minutesBetween(start, now) : 0;
}

// Inclusive list of UTC-midnight dates between from and to, optionally only on working weekdays.
export function plannedDates(from, to, workingDays, onlyWorkingDays) {
  const out = [];
  for (let t = from.getTime(); t <= to.getTime(); t += DAY) {
    const d = new Date(t);
    if (!onlyWorkingDays || workingDays.includes(d.getUTCDay())) out.push(d);
  }
  return out;
}

export function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}
