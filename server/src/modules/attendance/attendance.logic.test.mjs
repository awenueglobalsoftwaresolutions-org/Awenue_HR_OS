import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDays, dayStatus, deriveStatus, monthRange, summarize } from './attendance.logic.js';

const MON_FRI = [1, 2, 3, 4, 5];
const base = { holidays: new Set(), leave: new Set(), workingDays: MON_FRI, todayISO: '2026-03-20', joiningISO: '2024-01-01' };
// 2026-03-02 is a Monday, 03-07 a Saturday
const st = (date, weekday, over = {}) => dayStatus({ date, weekday, record: null, ...base, ...over });

test('month range handles 28/29/30/31 day months', () => {
  assert.equal(monthRange('2026-02').days, 28);
  assert.equal(monthRange('2028-02').days, 29);
  assert.equal(monthRange('2026-04').days, 30);
  assert.equal(monthRange('2026-03').days, 31);
});
test('half day when worked under half of standard hours', () => {
  assert.equal(deriveStatus(239, 8), 'HALF_DAY');
  assert.equal(deriveStatus(240, 8), 'PRESENT');
  assert.equal(deriveStatus(null, 8), 'PRESENT');
  assert.equal(deriveStatus(0, 8), 'HALF_DAY');
});
test('stored record always wins', () => {
  assert.equal(st('2026-03-07', 6, { record: { status: 'PRESENT' } }), 'PRESENT');
  assert.equal(st('2026-03-04', 3, { record: { status: 'ABSENT' }, leave: new Set(['2026-03-04']) }), 'ABSENT');
});
test('derived statuses without a record', () => {
  assert.equal(st('2026-03-04', 3), 'ABSENT');
  assert.equal(st('2026-03-07', 6), 'WEEKEND');
  assert.equal(st('2026-03-04', 3, { holidays: new Set(['2026-03-04']) }), 'HOLIDAY');
  assert.equal(st('2026-03-04', 3, { leave: new Set(['2026-03-04']) }), 'LEAVE');
});
test('holiday beats weekend and leave; weekend beats leave', () => {
  assert.equal(st('2026-03-07', 6, { holidays: new Set(['2026-03-07']) }), 'HOLIDAY');
  assert.equal(st('2026-03-07', 6, { leave: new Set(['2026-03-07']) }), 'WEEKEND');
  assert.equal(st('2026-03-04', 3, { holidays: new Set(['2026-03-04']), leave: new Set(['2026-03-04']) }), 'HOLIDAY');
});
test('future days and days before joining have no status', () => {
  assert.equal(st('2026-03-25', 3), null);
  assert.equal(st('2026-03-04', 3, { joiningISO: '2026-03-10' }), null);
  assert.equal(st('2026-03-25', 3, { leave: new Set(['2026-03-25']) }), 'LEAVE'); // planned leave shows ahead of time
});
test('custom work week changes what counts as a week off', () => {
  assert.equal(st('2026-03-07', 6, { workingDays: [0, 1, 2, 3, 4, 5, 6] }), 'ABSENT');
  assert.equal(st('2026-03-06', 5, { workingDays: [0, 1, 2, 3, 4] }), 'WEEKEND');
});
test('buildDays + summarize over a month', () => {
  const records = new Map([
    ['2026-03-02', { status: 'PRESENT', workedMinutes: 480, checkIn: 1, checkOut: 2 }],
    ['2026-03-03', { status: 'HALF_DAY', workedMinutes: 200, checkIn: 1, checkOut: 2 }],
    ['2026-03-04', { status: 'PRESENT', workedMinutes: null, checkIn: 1, checkOut: null }], // forgot to check out
  ]);
  const days = buildDays({ month: '2026-03', records, holidays: new Set(['2026-03-05']), leave: new Set(['2026-03-06']), workingDays: MON_FRI, todayISO: '2026-03-10', joiningISO: '2024-01-01' });
  assert.equal(days.length, 31);
  const s = summarize(days, '2026-03-10');
  // Mar 2 present, Mar 3 half day, Mar 4 present (no checkout), Mar 5 holiday, Mar 6 leave,
  // Mar 9 and Mar 10 (today, no record) absent, Mar 11-31 in the future => no status.
  // Weekends in March 2026 up to the 31st: 1,7,8,14,15,21,22,28,29 => 9 days.
  assert.deepEqual(s, { present: 2, halfDay: 1, absent: 2, leave: 1, holidays: 1, weekOffs: 9, workedMinutes: 680, missingCheckout: 1 });
});
test('today without checkout is not "missing"', () => {
  const records = new Map([['2026-03-10', { status: 'PRESENT', workedMinutes: null, checkIn: 1, checkOut: null }]]);
  const days = buildDays({ month: '2026-03', records, holidays: new Set(), leave: new Set(), workingDays: MON_FRI, todayISO: '2026-03-10', joiningISO: '2024-01-01' });
  assert.equal(summarize(days, '2026-03-10').missingCheckout, 0);
});
