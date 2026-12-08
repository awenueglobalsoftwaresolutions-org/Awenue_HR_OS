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
import { CRITERIA, canOfferMove, recommendation, scorecardAverage } from './recruitment.logic.js';

test('scorecard averages across criteria and ignores blanks', () => {
  assert.equal(scorecardAverage({ technical: 4, communication: 3, problem: 4, ownership: 3 }), 3.5);
  assert.equal(scorecardAverage({ technical: 2 }), 2);
  assert.equal(scorecardAverage(null), null);
  assert.equal(CRITERIA.length, 4);
});
test('recommendations follow the scorecard average', () => {
  assert.equal(recommendation(3.6), 'Strong hire');
  assert.equal(recommendation(3), 'Hire');
  assert.equal(recommendation(2.2), 'Undecided');
  assert.equal(recommendation(1.4), 'No hire');
  assert.equal(recommendation(null), 'No scorecard');
});
test('offers move forward only in sequence and never reopen', () => {
  assert.equal(canOfferMove('DRAFT', 'SENT'), true);
  assert.equal(canOfferMove('SENT', 'ACCEPTED'), true);
  assert.equal(canOfferMove('ACCEPTED', 'DRAFT'), false);
  assert.equal(canOfferMove('DECLINED', 'SENT'), false);
});
