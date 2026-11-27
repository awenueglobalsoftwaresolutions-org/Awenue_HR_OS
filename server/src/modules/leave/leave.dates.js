// Pure date helpers for leave (no database). All dates are UTC midnight.
export const DAY = 864e5;
export const iso = (d) => d.toISOString().slice(0, 10);
export const toDate = (s) => new Date(`${s}T00:00:00.000Z`);
export const todayUTC = () => { const n = new Date(); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())); };

// The leave year is identified by the calendar year in which it starts (fiscal year start month, 1 = January).
export const leaveYearOf = (date, startMonth = 1) => {
  const y = date.getUTCFullYear();
  return date.getUTCMonth() + 1 >= startMonth ? y : y - 1;
};
export const leaveYearRange = (year, startMonth = 1) => ({
  from: new Date(Date.UTC(year, startMonth - 1, 1)),
  to: new Date(Date.UTC(year + 1, startMonth - 1, 1) - DAY), // inclusive last day
});
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const leaveYearLabel = (year, startMonth = 1) =>
  (startMonth === 1 ? String(year) : `${MONTHS[startMonth - 1]} ${year} – ${MONTHS[(startMonth + 10) % 12]} ${year + 1}`);

// Counts days in [start, end] that fall on a working weekday (0 = Sunday) and are not holidays (Set of 'YYYY-MM-DD').
export function countWorkingDays(start, end, workingDays, holidays = new Set()) {
  let n = 0;
  for (let t = start.getTime(); t <= end.getTime(); t += DAY) {
    const d = new Date(t);
    if (workingDays.includes(d.getUTCDay()) && !holidays.has(iso(d))) n += 1;
  }
  return n;
}
