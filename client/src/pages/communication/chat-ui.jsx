import { Check, CheckCheck } from 'lucide-react';

const COLORS = ['bg-rose-500', 'bg-orange-500', 'bg-amber-500', 'bg-emerald-500', 'bg-teal-500', 'bg-sky-500', 'bg-indigo-500', 'bg-fuchsia-500'];
const TEXT_COLORS = ['text-rose-600', 'text-orange-600', 'text-amber-600', 'text-emerald-600', 'text-teal-600', 'text-sky-600', 'text-indigo-600', 'text-fuchsia-600'];
const hash = (s = '') => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
export const colorFor = (key) => COLORS[hash(key) % COLORS.length];
export const textColorFor = (key) => TEXT_COLORS[hash(key) % TEXT_COLORS.length];
export const initials = (name = '?') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';

export function Avatar({ name, id, size = 40, group = false, icon: Icon }) {
  return (
    <span style={{ width: size, height: size, fontSize: size * 0.38 }}
      className={`flex shrink-0 items-center justify-center rounded-full font-medium text-white ${Icon ? 'bg-brand-600' : colorFor(id ?? name)}`} aria-hidden="true">
      {Icon ? <Icon size={size * 0.5} /> : group ? '👥' : initials(name)}
    </span>
  );
}

// Single grey tick = sent, two grey = delivered, two blue = read.
export function Ticks({ status, size = 14 }) {
  if (!status) return null;
  if (status === 'SENT') return <Check size={size} className="text-slate-400" aria-label="Sent" />;
  return <CheckCheck size={size} className={status === 'READ' ? 'text-sky-500' : 'text-slate-400'} aria-label={status === 'READ' ? 'Read' : 'Delivered'} />;
}

const sameDay = (a, b) => a.toDateString() === b.toDateString();
export const clock = (d) => new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export function dayLabel(d) {
  const date = new Date(d); const now = new Date(); const y = new Date(); y.setDate(now.getDate() - 1);
  if (sameDay(date, now)) return 'Today';
  if (sameDay(date, y)) return 'Yesterday';
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}
// Short label for the chat list: time today, "Yesterday", weekday this week, otherwise date.
export function listTime(d) {
  if (!d) return '';
  const date = new Date(d); const now = new Date();
  if (sameDay(date, now)) return clock(d);
  const y = new Date(); y.setDate(now.getDate() - 1);
  if (sameDay(date, y)) return 'Yesterday';
  const days = (now - date) / 864e5;
  return days < 7 ? date.toLocaleDateString(undefined, { weekday: 'long' }) : date.toLocaleDateString(undefined, { day: '2-digit', month: '2-digit', year: '2-digit' });
}
export { sameDay };
