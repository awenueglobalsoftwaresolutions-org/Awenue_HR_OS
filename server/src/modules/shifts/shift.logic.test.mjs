import test from 'node:test';
import assert from 'node:assert/strict';
import { lateMinutesFor, plannedDates } from './shift.logic.js';
import { zonedToUtc } from '../attendance/attendance.time.js';
import { toDate } from '../leave/leave.dates.js';

const shift = { startTime: '09:00', graceMinutes: 10 };
const at = (hhmm) => zonedToUtc('2026-03-10', hhmm, 'Asia/Kolkata');

test('on time within grace is not late', () => {
  assert.equal(lateMinutesFor(at('08:50'), shift, '2026-03-10', 'Asia/Kolkata'), 0);
  assert.equal(lateMinutesFor(at('09:10'), shift, '2026-03-10', 'Asia/Kolkata'), 0);
});
test('late minutes are counted from shift start once grace is passed', () => {
  assert.equal(lateMinutesFor(at('09:25'), shift, '2026-03-10', 'Asia/Kolkata'), 25);
});
test('planned dates respect the work week', () => {
  const mon = toDate('2026-03-02');
  const sun = toDate('2026-03-08');
  assert.equal(plannedDates(mon, sun, [1, 2, 3, 4, 5], true).length, 5);
  assert.equal(plannedDates(mon, sun, [1, 2, 3, 4, 5], false).length, 7);
});
