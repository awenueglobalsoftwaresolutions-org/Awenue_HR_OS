import test from 'node:test';
import assert from 'node:assert/strict';
import { DOCX, canView, cleanFileName, contentDisposition, expiresWithin, sniffMime } from './document.logic.js';
import { toDate } from '../leave/leave.dates.js';

test('file type is detected from bytes', () => {
  assert.equal(sniffMime(Buffer.from('%PDF-1.7 rest of file')), 'application/pdf');
  assert.equal(sniffMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])), 'image/png');
  assert.equal(sniffMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0])), 'image/jpeg');
  const docx = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(20), Buffer.from('word/document.xml')]);
  assert.equal(sniffMime(docx), DOCX);
});
test('disguised or unknown files are rejected', () => {
  assert.equal(sniffMime(Buffer.from('MZ\x90\x00 executable')), null);
  assert.equal(sniffMime(Buffer.from('plain text')), null);
  assert.equal(sniffMime(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0])), null); // zip without a Word body
  assert.equal(sniffMime(Buffer.alloc(0)), null);
});
test('file names are reduced to a safe base name', () => {
  assert.equal(cleanFileName('../../etc/passwd'), 'passwd');
  assert.equal(cleanFileName('C:\\Users\\x\\offer "final".pdf'), 'offer final.pdf');
  assert.equal(cleanFileName(''), 'document');
});
test('content-disposition is ASCII-safe and keeps Unicode names', () => {
  const h = contentDisposition('ऑफर letter.pdf');
  assert.ok(h.startsWith('attachment; filename="'));
  assert.ok(h.includes("filename*=UTF-8''"));
  assert.ok(!/[^\x20-\x7e]/.test(h.split("; filename*")[0]));
});
test('access rules', () => {
  const company = { employeeId: null, deletedAt: null };
  const mine = { employeeId: 'e1', deletedAt: null };
  const theirs = { employeeId: 'e2', deletedAt: null };
  const employee = { permissions: ['documents.read'] };
  const hr = { permissions: ['documents.read', 'documents.manage'] };
  assert.equal(canView(company, employee, 'e1'), true);
  assert.equal(canView(mine, employee, 'e1'), true);
  assert.equal(canView(theirs, employee, 'e1'), false);
  assert.equal(canView(theirs, hr, null), true);
  assert.equal(canView({ ...company, deletedAt: new Date() }, hr, null), false);
  assert.equal(canView(mine, employee, null), false);
});
test('expiring within 30 days', () => {
  const today = toDate('2026-03-10');
  assert.equal(expiresWithin(toDate('2026-03-20'), today), true);
  assert.equal(expiresWithin(toDate('2026-05-01'), today), false);
  assert.equal(expiresWithin(toDate('2026-03-01'), today), false);
  assert.equal(expiresWithin(null, today), false);
});

test('classified documents need the classified permission, even for HR and the person concerned', () => {
  const secret = { employeeId: 'e1', deletedAt: null, classified: true };
  const hr = { permissions: ['documents.read', 'documents.manage'] };
  const superAdmin = { permissions: ['documents.read', 'documents.manage', 'documents.classified'] };
  const person = { permissions: ['documents.read'] };
  assert.equal(canView(secret, hr, 'e2'), false);
  assert.equal(canView(secret, person, 'e1'), false);
  assert.equal(canView(secret, superAdmin, null), true);
});
