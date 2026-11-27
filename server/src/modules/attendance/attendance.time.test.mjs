import test from 'node:test';
import assert from 'node:assert/strict';
import { localDateISO, localMonth, minutesBetween, zonedToUtc } from './attendance.time.js';

test('Asia/Kolkata is UTC+5:30', () => {
  assert.equal(zonedToUtc('2026-03-10', '09:00', 'Asia/Kolkata').toISOString(), '2026-03-10T03:30:00.000Z');
});
test('UTC is identity', () => {
  assert.equal(zonedToUtc('2026-03-10', '23:59', 'UTC').toISOString(), '2026-03-10T23:59:00.000Z');
});
test('New York winter (EST, UTC-5) and summer (EDT, UTC-4)', () => {
  assert.equal(zonedToUtc('2026-01-15', '09:00', 'America/New_York').toISOString(), '2026-01-15T14:00:00.000Z');
  assert.equal(zonedToUtc('2026-07-15', '09:00', 'America/New_York').toISOString(), '2026-07-15T13:00:00.000Z');
});
test('local date can differ from UTC date', () => {
  assert.equal(localDateISO(new Date('2026-03-10T20:00:00Z'), 'Asia/Kolkata'), '2026-03-11');
  assert.equal(localDateISO(new Date('2026-03-10T20:00:00Z'), 'UTC'), '2026-03-10');
  assert.equal(localDateISO(new Date('2026-03-10T03:00:00Z'), 'America/Los_Angeles'), '2026-03-09');
});
test('local month rolls over at local midnight', () => {
  assert.equal(localMonth(new Date('2026-03-31T19:00:00Z'), 'Asia/Kolkata'), '2026-04');
});
test('round trip: local time -> UTC -> local date', () => {
  for (const tz of ['Asia/Kolkata', 'America/New_York', 'Australia/Sydney', 'UTC']) {
    const utc = zonedToUtc('2026-06-20', '00:30', tz);
    assert.equal(localDateISO(utc, tz), '2026-06-20', tz);
  }
});
test('minutesBetween never goes negative', () => {
  assert.equal(minutesBetween(new Date('2026-01-01T09:00:00Z'), new Date('2026-01-01T17:30:00Z')), 510);
  assert.equal(minutesBetween(new Date('2026-01-01T09:00:00Z'), new Date('2026-01-01T08:00:00Z')), 0);
});
