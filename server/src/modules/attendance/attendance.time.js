// Timezone helpers (no dependencies). Attendance dates are "company-local" calendar days.
const cache = new Map();
const formatter = (tz) => {
  if (!cache.has(tz)) {
    cache.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  }
  return cache.get(tz);
};
const pad = (n) => String(n).padStart(2, '0');

export function tzParts(instant, tz) {
  const p = Object.fromEntries(formatter(tz).formatToParts(instant).filter((x) => x.type !== 'literal').map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second };
}
export const tzOffsetMs = (instant, tz) => {
  const p = tzParts(instant, tz);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(instant.getTime() / 1000) * 1000;
};
export const localDateISO = (instant, tz) => { const p = tzParts(instant, tz); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; };
export const localMonth = (instant, tz) => localDateISO(instant, tz).slice(0, 7);

// 'YYYY-MM-DD' + 'HH:MM' in the given timezone -> the matching UTC instant (DST-safe for normal times).
export function zonedToUtc(dateISO, hhmm, tz) {
  const [y, m, d] = dateISO.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  let t = guess - tzOffsetMs(new Date(guess), tz);
  const second = guess - tzOffsetMs(new Date(t), tz);
  if (second !== t) t = second;
  return new Date(t);
}
export const minutesBetween = (a, b) => Math.max(0, Math.round((b.getTime() - a.getTime()) / 60000));
