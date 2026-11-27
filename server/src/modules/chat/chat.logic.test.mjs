import test from 'node:test';
import assert from 'node:assert/strict';
import { canDeleteForEveryone, directKey, messageStatus, nextAdmin, preview } from './chat.logic.js';

const t = (s) => new Date(s);

test('a direct chat key is the same whoever starts it', () => {
  assert.equal(directKey('b', 'a'), directKey('a', 'b'));
  assert.notEqual(directKey('a', 'b'), directKey('a', 'c'));
});
test('ticks: sent, delivered, read', () => {
  const m = { createdAt: t('2026-03-10T10:00:00Z') };
  assert.equal(messageStatus(m, []), 'SENT');
  assert.equal(messageStatus(m, [{ lastDeliveredAt: null, lastReadAt: null }]), 'SENT');
  assert.equal(messageStatus(m, [{ lastDeliveredAt: t('2026-03-10T10:00:05Z'), lastReadAt: null }]), 'DELIVERED');
  assert.equal(messageStatus(m, [{ lastDeliveredAt: t('2026-03-10T10:00:05Z'), lastReadAt: t('2026-03-10T10:01:00Z') }]), 'READ');
});
test('group ticks need every other member', () => {
  const m = { createdAt: t('2026-03-10T10:00:00Z') };
  const seen = { lastDeliveredAt: t('2026-03-10T10:02:00Z'), lastReadAt: t('2026-03-10T10:02:00Z') };
  const only = { lastDeliveredAt: t('2026-03-10T10:02:00Z'), lastReadAt: null };
  assert.equal(messageStatus(m, [seen, only]), 'DELIVERED');
  assert.equal(messageStatus(m, [seen, seen]), 'READ');
  assert.equal(messageStatus(m, [seen, { lastDeliveredAt: null, lastReadAt: null }]), 'SENT');
});
test('read before the message was sent does not count', () => {
  const m = { createdAt: t('2026-03-10T10:00:00Z') };
  assert.equal(messageStatus(m, [{ lastDeliveredAt: t('2026-03-10T09:00:00Z'), lastReadAt: t('2026-03-10T09:00:00Z') }]), 'SENT');
});
test('delete for everyone: sender only, text only, within 48 hours', () => {
  const m = { senderId: 'u1', kind: 'TEXT', createdAt: t('2026-03-10T10:00:00Z'), deletedAt: null };
  assert.equal(canDeleteForEveryone(m, 'u1', t('2026-03-11T10:00:00Z')), true);
  assert.equal(canDeleteForEveryone(m, 'u2', t('2026-03-11T10:00:00Z')), false);
  assert.equal(canDeleteForEveryone(m, 'u1', t('2026-03-13T10:00:00Z')), false);
  assert.equal(canDeleteForEveryone({ ...m, kind: 'SYSTEM' }, 'u1', t('2026-03-10T11:00:00Z')), false);
  assert.equal(canDeleteForEveryone({ ...m, deletedAt: t('2026-03-10T10:30:00Z') }, 'u1', t('2026-03-10T11:00:00Z')), false);
});
test('previews are single-line and trimmed', () => {
  assert.equal(preview('hello\n\n  world'), 'hello world');
  assert.equal(preview('x'.repeat(100), 10), 'xxxxxxxxx…');
  assert.equal(preview(null), '');
});
test('the longest-standing member becomes admin when no admin is left', () => {
  const a = { userId: 'a', role: 'MEMBER', joinedAt: t('2026-01-02T00:00:00Z') };
  const b = { userId: 'b', role: 'MEMBER', joinedAt: t('2026-01-01T00:00:00Z') };
  assert.equal(nextAdmin([a, b]), 'b');
  assert.equal(nextAdmin([{ ...a, role: 'ADMIN' }, b]), null);
  assert.equal(nextAdmin([]), null);
});
