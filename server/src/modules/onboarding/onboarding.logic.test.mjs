import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, isOverdue, planState } from './onboarding.logic.js';
import { toDate } from '../leave/leave.dates.js';

test('addDays moves across month boundaries, negative allowed', () => {
  assert.equal(addDays(toDate('2026-03-02'), -3).toISOString().slice(0, 10), '2026-02-27');
  assert.equal(addDays(toDate('2026-02-27'), 3).toISOString().slice(0, 10), '2026-03-02');
});
test('overdue only when pending and past due', () => {
  const today = toDate('2026-03-10');
  assert.equal(isOverdue({ status: 'PENDING', dueDate: toDate('2026-03-09') }, today), true);
  assert.equal(isOverdue({ status: 'PENDING', dueDate: toDate('2026-03-10') }, today), false);
  assert.equal(isOverdue({ status: 'DONE', dueDate: toDate('2026-03-01') }, today), false);
});
test('plan progress and completion', () => {
  const partial = planState([{ status: 'DONE' }, { status: 'PENDING' }]);
  assert.equal(partial.percent, 50);
  assert.equal(partial.complete, false);
  const full = planState([{ status: 'DONE' }, { status: 'SKIPPED' }]);
  assert.equal(full.percent, 100);
  assert.equal(full.complete, true);
  assert.equal(planState([]).complete, false);
});
