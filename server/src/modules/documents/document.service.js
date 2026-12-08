import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { prisma } from '../../config/db.js';
import { HttpError } from '../../middleware/error.js';
import { audit } from '../../shared/audit/audit.service.js';
import { notify } from '../../shared/notifications/notification.service.js';
import { DAY, todayUTC } from '../leave/leave.dates.js';
import { MAX_BYTES, canView, cleanFileName, expiresWithin, extensionFor, sniffMime } from './document.logic.js';

// Files live outside any public folder. Set DOCUMENT_DIR to a path on a backed-up, access-restricted disk.
const STORAGE_DIR = process.env.DOCUMENT_DIR ? path.resolve(process.env.DOCUMENT_DIR) : path.resolve(process.cwd(), 'storage', 'documents');
const can = (user, perm) => user.permissions.includes(perm);
const LIST_SELECT = {
  id: true, title: true, category: true, fileName: true, mimeType: true, sizeBytes: true, expiresOn: true, createdAt: true, employeeId: true, classified: true,
  employee: { select: { employeeCode: true, firstName: true, lastName: true } },
};
const myEmployeeId = async (user) => (await prisma.employee.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } }))?.id ?? null;
const shape = (d, today) => ({ ...d, owner: d.employee ? `${d.employee.firstName} ${d.employee.lastName}` : 'Company', expiringSoon: expiresWithin(d.expiresOn, today) });

export async function list(query, user) {
  const manage = can(user, 'documents.manage');
  const me = await myEmployeeId(user);
  if (!manage && query.scope === 'all') throw new HttpError(403, 'Forbidden');
  if (!manage && query.employeeId) throw new HttpError(403, 'Forbidden');
  const and = [];
  if (!manage) and.push({ OR: [{ employeeId: null }, ...(me ? [{ employeeId: me }] : [])] });
  // Each scope is one bucket. Classified documents appear only in the 'classified' scope.
  if (query.scope === 'classified') {
    if (!can(user, 'documents.classified')) throw new HttpError(403, 'Forbidden');
    and.push({ classified: true });
  } else {
    and.push({ classified: false });
  }
  and.push({ candidateId: null }); // candidate files are never listed in the document library
  if (query.scope === 'company') and.push({ employeeId: null });
  if (query.scope === 'employee') {
    if (!manage) throw new HttpError(403, 'Forbidden');
    and.push({ employeeId: { not: null } });
  }
  if (query.scope === 'personal') and.push(me ? { employeeId: me } : { employeeId: '__none__' });
  if (query.employeeId) and.push({ employeeId: query.employeeId });
  if (query.category) and.push({ category: query.category });
  if (query.q) and.push({ OR: [{ title: { contains: query.q, mode: 'insensitive' } }, { fileName: { contains: query.q, mode: 'insensitive' } }] });
  const today = todayUTC();
  if (query.expiringSoon) and.push({ expiresOn: { gte: today, lte: new Date(today.getTime() + 30 * DAY) } });
  const where = { deletedAt: null, AND: and };
  const [rows, total] = await Promise.all([
    prisma.document.findMany({ where, select: LIST_SELECT, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.limit, take: query.limit }),
    prisma.document.count({ where }),
  ]);
  return { items: rows.map((d) => shape(d, today)), total, page: query.page, limit: query.limit };
}

export async function upload(meta, buffer, user, ip) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new HttpError(400, 'Attach a file to upload');
  if (buffer.length > MAX_BYTES) throw new HttpError(413, 'File is too large (maximum 10 MB)');
  const mimeType = sniffMime(buffer);
  if (!mimeType) throw new HttpError(400, 'Unsupported file. Allowed types: PDF, PNG, JPEG, Word (DOCX)');

  if (meta.classified && !can(user, 'documents.classified')) throw new HttpError(403, 'Only classified-document holders can upload classified files');
  let emp = null;
  if (meta.employeeId) {
    emp = await prisma.employee.findFirst({ where: { id: meta.employeeId, deletedAt: null }, select: { id: true, userId: true, firstName: true, lastName: true } });
    if (!emp) throw new HttpError(400, 'Employee not found');
  }
  const storageKey = `${randomUUID()}${extensionFor(mimeType)}`;
  await fs.mkdir(STORAGE_DIR, { recursive: true });
  await fs.writeFile(path.join(STORAGE_DIR, storageKey), buffer, { flag: 'wx' });
  const fileName = cleanFileName(meta.fileName);
  let row;
  try {
    row = await prisma.document.create({
      data: {
        title: meta.title ?? fileName, category: meta.category, employeeId: emp?.id ?? null, fileName, mimeType,
        sizeBytes: buffer.length, storageKey, expiresOn: meta.expiresOn ?? null, uploadedById: user.id, classified: !!meta.classified,
      },
      select: LIST_SELECT,
    });
  } catch (err) {
    await fs.rm(path.join(STORAGE_DIR, storageKey), { force: true });
    throw err;
  }
  await audit({ actorId: user.id, action: 'DOCUMENT_UPLOAD', entity: 'Document', entityId: row.id, after: { title: row.title, category: row.category, owner: emp ? emp.id : 'company', sizeBytes: row.sizeBytes }, ip });
  if (emp?.userId && !meta.classified) await notify([emp.userId], { title: 'New document in your records', body: row.title, link: '/documents' });
  return shape(row, todayUTC());
}

export async function download(id, user, ip) {
  const doc = await prisma.document.findFirst({ where: { id, deletedAt: null } });
  if (!doc || !canView(doc, user, await myEmployeeId(user))) throw new HttpError(404, 'Document not found');
  let buffer;
  try {
    buffer = await fs.readFile(path.join(STORAGE_DIR, doc.storageKey));
  } catch {
    throw new HttpError(500, 'The file is missing from document storage. Please contact HR.');
  }
  await audit({ actorId: user.id, action: 'DOCUMENT_DOWNLOAD', entity: 'Document', entityId: id, ip });
  return { doc, buffer };
}

export async function remove(id, user, ip) {
  const doc = await prisma.document.findFirst({ where: { id, deletedAt: null } });
  if (!doc || (doc.classified && !can(user, 'documents.classified'))) throw new HttpError(404, 'Document not found');
  // Soft delete: the file stays on disk for retention and is hidden from every list and download.
  await prisma.document.update({ where: { id }, data: { deletedAt: new Date() } });
  await audit({ actorId: user.id, action: 'DOCUMENT_DELETE', entity: 'Document', entityId: id, before: { title: doc.title, employeeId: doc.employeeId }, ip });
}

// Used by other modules (e.g. expense receipts) that have already checked their own permissions.
export async function storeDocument({ buffer, fileName, title, category, employeeId = null, candidateId = null, uploadedById, ip }) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new HttpError(400, 'Attach a file to upload');
  if (buffer.length > MAX_BYTES) throw new HttpError(413, 'File is too large (maximum 10 MB)');
  const mimeType = sniffMime(buffer);
  if (!mimeType) throw new HttpError(400, 'Unsupported file. Allowed types: PDF, PNG, JPEG, Word (DOCX)');
  const storageKey = `${randomUUID()}${extensionFor(mimeType)}`;
  await fs.mkdir(STORAGE_DIR, { recursive: true });
  await fs.writeFile(path.join(STORAGE_DIR, storageKey), buffer, { flag: 'wx' });
  const name = cleanFileName(fileName);
  try {
    const row = await prisma.document.create({
      data: { title: title || name, category, employeeId, candidateId, fileName: name, mimeType, sizeBytes: buffer.length, storageKey, uploadedById },
      select: LIST_SELECT,
    });
    await audit({ actorId: uploadedById, action: 'DOCUMENT_UPLOAD', entity: 'Document', entityId: row.id, after: { title: row.title, category, owner: employeeId ?? 'company', sizeBytes: row.sizeBytes }, ip });
    return row;
  } catch (err) {
    await fs.rm(path.join(STORAGE_DIR, storageKey), { force: true });
    throw err;
  }
}

export async function softDeleteDocument(id) {
  await prisma.document.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: new Date() } });
}
