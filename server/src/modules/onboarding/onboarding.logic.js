// Pure onboarding rules (no database).
import { DAY } from '../leave/leave.dates.js';

export const addDays = (d, n) => new Date(d.getTime() + n * DAY);
export const isOverdue = (item, today) => item.status === 'PENDING' && new Date(item.dueDate).getTime() < today.getTime();

export function planState(items) {
  const total = items.length;
  const done = items.filter((i) => i.status === 'DONE').length;
  const skipped = items.filter((i) => i.status === 'SKIPPED').length;
  const open = total - done - skipped;
  return { total, done, skipped, open, percent: total ? Math.round(((done + skipped) / total) * 100) : 0, complete: total > 0 && open === 0 };
}
