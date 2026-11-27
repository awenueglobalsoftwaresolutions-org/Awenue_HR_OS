import test from 'node:test';
import assert from 'node:assert/strict';
import { daysUntil, greetingFor, nextOccurrence, upcomingWorkAnniversaries, yearsOn } from './dashboard.logic.js';

test('greeting uses the requested timezone', () => {
  assert.equal(greetingFor(new Date('2025-01-01T04:30:00.000Z'), 'Asia/Kolkata'), 'Good morning');
  assert.equal(greetingFor(new Date('2025-01-01T12:00:00.000Z'), 'UTC'), 'Good afternoon');
  assert.equal(greetingFor(new Date('2025-01-01T18:00:00.000Z'), 'UTC'), 'Good evening');
});

test('anniversaries include today and the end of the window, but not employees under one year', () => {
  const employees = [
    { id: 'today', firstName: 'Ada', lastName: 'Lovelace', joiningDate: '2020-06-15T00:00:00.000Z' },
    { id: 'last-day', firstName: 'Grace', lastName: 'Hopper', joiningDate: '2019-07-15T00:00:00.000Z' },
    { id: 'too-new', firstName: 'Alan', lastName: 'Turing', joiningDate: '2025-06-20T00:00:00.000Z' },
    { id: 'outside', firstName: 'Katherine', lastName: 'Johnson', joiningDate: '2020-07-16T00:00:00.000Z' },
  ];

  const anniversaries = upcomingWorkAnniversaries(employees, '2025-06-15T00:00:00.000Z', 30);
  assert.deepEqual(anniversaries.map(({ id, years, daysUntil }) => ({ id, years, daysUntil })), [
    { id: 'today', years: 5, daysUntil: 0 },
    { id: 'last-day', years: 6, daysUntil: 30 },
  ]);
});

test('anniversary windows correctly cross year boundaries and handle leap-day hires', () => {
  const anniversaries = upcomingWorkAnniversaries([
    { id: 'leap', firstName: 'Rae', lastName: 'Smith', joiningDate: '2020-02-29T00:00:00.000Z' },
  ], '2025-02-27T00:00:00.000Z', 2);

  assert.equal(anniversaries[0].daysUntil, 1);
  assert.equal(anniversaries[0].years, 5);
});

test('anniversary date helpers return the next UTC occurrence and completed years', () => {
  const today = new Date('2025-12-31T12:00:00.000Z');
  const occurrence = nextOccurrence(1, 1, today);

  assert.equal(occurrence.toISOString(), '2026-01-01T00:00:00.000Z');
  assert.equal(daysUntil(occurrence, today), 1);
  assert.equal(yearsOn('2020-01-01T00:00:00.000Z', occurrence), 6);
  assert.equal(
    nextOccurrence(2, 29, new Date('2025-01-01T00:00:00.000Z')).toISOString(),
    '2025-02-28T00:00:00.000Z',
  );
});
