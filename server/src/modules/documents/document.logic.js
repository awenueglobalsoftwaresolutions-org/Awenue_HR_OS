// Pure document rules (no database, no disk).
import { DAY } from '../leave/leave.dates.js';

export const MAX_BYTES = 10 * 1024 * 1024;
export const CATEGORIES = ['POLICY', 'CONTRACT', 'IDENTITY', 'EDUCATION', 'CERTIFICATE', 'OTHER'];
export const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const EXT = { 'application/pdf': '.pdf', 'image/png': '.png', 'image/jpeg': '.jpg', [DOCX]: '.docx' };

// Decide the file type from its bytes, never from the name or the client's declared type.
export function sniffMime(buf) {
  if (buf.length >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 4 && buf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) && buf.indexOf('word/document.xml') !== -1) return DOCX;
  return null;
}
export const extensionFor = (mime) => EXT[mime];

// Strip folders, control characters and quotes from a user-supplied file name.
export function cleanFileName(name) {
  const base = String(name || 'document').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f"\\]/g, '').trim();
  return (base || 'document').slice(0, 200);
}

// Safe header value for any Unicode name.
export function contentDisposition(name) {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

// HR sees everything. Everyone else sees company documents and documents about themselves.
export function canView(doc, user, myEmployeeId) {
  if (doc.deletedAt) return false;
  // Classified documents are for classified holders only, even when the viewer is HR or the person concerned.
  if (doc.classified && !user.permissions.includes('documents.classified')) return false;
  if (doc.candidateId) return user.permissions.includes('recruitment.read');
  if (user.permissions.includes('documents.manage')) return true;
  if (!doc.employeeId) return true;
  return !!myEmployeeId && doc.employeeId === myEmployeeId;
}

export const expiresWithin = (expiresOn, today, days = 30) =>
  !!expiresOn && expiresOn.getTime() >= today.getTime() && expiresOn.getTime() - today.getTime() <= days * DAY;
