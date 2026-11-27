import test from 'node:test';
import assert from 'node:assert/strict';
import { canHire, canMoveStage, canSchedule, isFilled } from './recruitment.logic.js';

test('candidates move forward one step at a time', () => {
  assert.equal(canMoveStage('APPLIED', 'SCREENING'), true);
  assert.equal(canMoveStage('APPLIED', 'INTERVIEW'), false);
  assert.equal(canMoveStage('INTERVIEW', 'OFFER'), true);
  assert.equal(canMoveStage('OFFER', 'HIRED'), true);
});
test('closed outcomes cannot be reopened', () => {
  assert.equal(canMoveStage('REJECTED', 'APPLIED'), false);
  assert.equal(canMoveStage('HIRED', 'REJECTED'), false);
  assert.equal(canMoveStage('WITHDRAWN', 'SCREENING'), false);
});
test('interviews only at the interview stage; hiring only from an offer without an employee record', () => {
  assert.equal(canSchedule('INTERVIEW'), true);
  assert.equal(canSchedule('SCREENING'), false);
  assert.equal(canHire('OFFER', null), true);
  assert.equal(canHire('OFFER', 'emp1'), false);
  assert.equal(canHire('INTERVIEW', null), false);
});
test('openings fill up', () => {
  assert.equal(isFilled(1, 1), true);
  assert.equal(isFilled(0, 2), false);
});
