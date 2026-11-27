import test from 'node:test';
import assert from 'node:assert/strict';
import { countWorkingDays, iso, leaveYearLabel, leaveYearOf, leaveYearRange, toDate } from './leave.dates.js';

const MON_FRI = [1, 2, 3, 4, 5];

test('counts working days across a weekend', () => {
  // Mon 2026-03-02 .. Mon 2026-03-09 => 6 working days
  assert.equal(countWorkingDays(toDate('2026-03-02'), toDate('2026-03-09'), MON_FRI), 6);
});
test('weekend-only range has zero working days', () => {
  assert.equal(countWorkingDays(toDate('2026-03-07'), toDate('2026-03-08'), MON_FRI), 0);
});
test('single working day', () => {
  assert.equal(countWorkingDays(toDate('2026-03-04'), toDate('2026-03-04'), MON_FRI), 1);
});
test('holidays are excluded', () => {
  assert.equal(countWorkingDays(toDate('2026-03-02'), toDate('2026-03-06'), MON_FRI, new Set(['2026-03-04'])), 4);
});
test('custom work week (Sun-Thu)', () => {
  // Sun 2026-03-01 .. Sat 2026-03-07 with Sun-Thu working => 5
  assert.equal(countWorkingDays(toDate('2026-03-01'), toDate('2026-03-07'), [0, 1, 2, 3, 4]), 5);
});
test('six-day week counts Saturday', () => {
  assert.equal(countWorkingDays(toDate('2026-03-02'), toDate('2026-03-08'), [1, 2, 3, 4, 5, 6]), 6);
});
test('leave year, calendar (starts January)', () => {
  assert.equal(leaveYearOf(toDate('2026-01-01'), 1), 2026);
  assert.equal(leaveYearOf(toDate('2026-12-31'), 1), 2026);
});
test('leave year, April start', () => {
  assert.equal(leaveYearOf(toDate('2026-03-31'), 4), 2025);
  assert.equal(leaveYearOf(toDate('2026-04-01'), 4), 2026);
  assert.equal(leaveYearOf(toDate('2026-12-15'), 4), 2026);
});
test('leave year range', () => {
  const r = leaveYearRange(2026, 4);
  assert.equal(iso(r.from), '2026-04-01');
  assert.equal(iso(r.to), '2027-03-31');
  const c = leaveYearRange(2026, 1);
  assert.equal(iso(c.from), '2026-01-01');
  assert.equal(iso(c.to), '2026-12-31');
});
test('leave year labels', () => {
  assert.equal(leaveYearLabel(2026, 1), '2026');
  assert.equal(leaveYearLabel(2026, 4), 'Apr 2026 – Mar 2027');
});
test('month rollover and leap day are handled', () => {
  assert.equal(countWorkingDays(toDate('2028-02-28'), toDate('2028-03-01'), [0, 1, 2, 3, 4, 5, 6]), 3); // 28, 29 (leap), 1
});
