import test from 'node:test';
import assert from 'node:assert/strict';
import { completeness, text } from './employee.logic.js';

test('a complete profile is 100% with nothing missing', () => {
  const full = { phone: '1', address: 'a', dateOfBirth: new Date(), gender: 'F', departmentId: 'd', designationId: 'g', locationId: 'l' };
  assert.deepEqual(completeness(full), { percent: 100, missing: [] });
});
test('missing fields are listed by label, and blanks count as missing', () => {
  const c = completeness({ phone: '', address: null, dateOfBirth: new Date(), gender: 'F', departmentId: 'd', designationId: null, locationId: 'l' });
  assert.deepEqual(c.missing, ['Phone', 'Address', 'Job title']);
  assert.equal(c.percent, 57);
});
test('an absent manager does not reduce completeness', () => {
  const full = { phone: '1', address: 'a', dateOfBirth: new Date(), gender: 'F', departmentId: 'd', designationId: 'g', locationId: 'l', managerId: null };
  assert.equal(completeness(full).percent, 100);
});
test('text() turns null and undefined into empty strings', () => {
  assert.equal(text(null), '');
  assert.equal(text(undefined), '');
  assert.equal(text(0), '0');
});
