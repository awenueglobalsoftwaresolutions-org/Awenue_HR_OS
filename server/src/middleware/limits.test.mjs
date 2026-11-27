import test from 'node:test';
import assert from 'node:assert/strict';
import { sessionKey } from './limits.js';

test('two people on the same IP get different limit buckets', () => {
  const a = sessionKey({ headers: { authorization: 'Bearer token-a' }, ip: '203.0.113.5' });
  const b = sessionKey({ headers: { authorization: 'Bearer token-b' }, ip: '203.0.113.5' });
  assert.notEqual(a, b);
});
test('the same person keeps the same bucket', () => {
  const k1 = sessionKey({ headers: { authorization: 'Bearer same' }, ip: '1.1.1.1' });
  const k2 = sessionKey({ headers: { authorization: 'Bearer same' }, ip: '2.2.2.2' });
  assert.equal(k1, k2);
});
test('anonymous requests fall back to the IP and never expose the token', () => {
  assert.equal(sessionKey({ headers: {}, ip: '9.9.9.9' }), 'ip:9.9.9.9');
  assert.ok(!sessionKey({ headers: { authorization: 'Bearer secret-token' }, ip: '1.1.1.1' }).includes('secret'));
});
