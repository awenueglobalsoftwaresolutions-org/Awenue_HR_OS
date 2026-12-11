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
  // The folder must be in the same place as the file: company, one person's, or classified.
  let folderId = null;
  if (meta.folderId) {
    const folder = await prisma.documentFolder.findUnique({ where: { id: meta.folderId } });
    const space = meta.classified ? 'CLASSIFIED' : emp ? 'EMPLOYEE' : 'COMPANY';
    if (!folder || folder.space !== space || (folder.employeeId ?? null) !== (emp?.id ?? null)) throw new HttpError(400, 'That folder is not in the place you are uploading to');
    folderId = folder.id;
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
        sizeBytes: buffer.length, storageKey, expiresOn: meta.expiresOn ?? null, uploadedById: user.id, classified: !!meta.classified, folderId,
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

// ---------- File manager: folders and placement
const resolveEmployee = async (raw, user) => (raw === 'me' ? myEmployeeId(user) : raw ?? null);

// Reading a space: company is for everyone with documents access; classified needs its permission;
// a person's own space is readable by HR and by that person.
async function assertRead(space, employeeId, user) {
  if (space === 'CLASSIFIED' && !can(user, 'documents.classified')) throw new HttpError(403, 'Restricted to classified-document holders');
  if (space === 'EMPLOYEE') {
    if (!employeeId) throw new HttpError(400, 'Choose a person');
    if (!can(user, 'documents.manage') && employeeId !== (await myEmployeeId(user))) throw new HttpError(403, 'Forbidden');
  }
}
// Changing anything in a space needs HR access, plus classified access for the classified space.
function assertWrite(space, user) {
  if (space === 'CLASSIFIED' && !can(user, 'documents.classified')) throw new HttpError(403, 'Restricted to classified-document holders');
  if (!can(user, 'documents.manage')) throw new HttpError(403, 'Only HR can change files and folders');
}
const spaceOfDocument = (d) => (d.classified ? 'CLASSIFIED' : d.employeeId ? 'EMPLOYEE' : 'COMPANY');

async function ancestorsOf(folder) {
  const trail = [];
  let cur = folder;
  while (cur) {
    trail.unshift({ id: cur.id, name: cur.name });
    cur = cur.parentId ? await prisma.documentFolder.findUnique({ where: { id: cur.parentId } }) : null;
  }
  return trail;
}

export async function browse(q, user) {
  const employeeId = await resolveEmployee(q.employeeId, user);
  await assertRead(q.space, employeeId, user);
  const scope = { space: q.space, employeeId: employeeId ?? null };
  let folder = null;
  if (q.folderId) {
    folder = await prisma.documentFolder.findFirst({ where: { id: q.folderId, ...scope } });
    if (!folder) throw new HttpError(404, 'Folder not found');
  }
  const [folders, files] = await Promise.all([
    prisma.documentFolder.findMany({
      where: { ...scope, parentId: folder?.id ?? null }, orderBy: { name: 'asc' },
      include: { _count: { select: { children: true, documents: { where: { deletedAt: null } } } } },
    }),
    prisma.document.findMany({
      where: { deletedAt: null, candidateId: null, folderId: folder?.id ?? null, classified: q.space === 'CLASSIFIED', employeeId: employeeId ?? null },
      orderBy: { title: 'asc' }, select: LIST_SELECT,
    }),
  ]);
  return {
    space: q.space,
    employeeId: employeeId ?? null,
    folder: folder ? { id: folder.id, name: folder.name, parentId: folder.parentId } : null,
    breadcrumb: folder ? await ancestorsOf(folder) : [],
    folders: folders.map((f) => ({ id: f.id, name: f.name, parentId: f.parentId, childCount: f._count.children, fileCount: f._count.documents, updatedAt: f.updatedAt })),
    files: files.map((d) => shape(d, todayUTC())),
  };
}

// Every folder in a space with its full path, for the "Move to" picker.
export async function allFolders(q, user) {
  const employeeId = await resolveEmployee(q.employeeId, user);
  await assertRead(q.space, employeeId, user);
  const rows = await prisma.documentFolder.findMany({ where: { space: q.space, employeeId: employeeId ?? null }, select: { id: true, name: true, parentId: true } });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const pathOf = (r) => { const parts = []; let cur = r; while (cur) { parts.unshift(cur.name); cur = cur.parentId ? byId.get(cur.parentId) : null; } return parts.join(' / '); };
  return rows.map((r) => ({ id: r.id, name: r.name, parentId: r.parentId, path: pathOf(r) })).sort((a, b) => a.path.localeCompare(b.path));
}

async function assertSameName(space, employeeId, parentId, name, exceptId = null) {
  const clash = await prisma.documentFolder.findFirst({
    where: { space, employeeId: employeeId ?? null, parentId: parentId ?? null, name: { equals: name, mode: 'insensitive' }, ...(exceptId && { id: { not: exceptId } }) },
  });
  if (clash) throw new HttpError(409, 'A folder with this name already exists here');
}

export async function createFolder(body, user, ip) {
  const employeeId = await resolveEmployee(body.employeeId, user);
  assertWrite(body.space, user);
  if (body.space === 'EMPLOYEE') {
    if (!employeeId) throw new HttpError(400, 'Choose a person for this folder');
    if (!(await prisma.employee.findFirst({ where: { id: employeeId, deletedAt: null }, select: { id: true } }))) throw new HttpError(400, 'Employee not found');
  }
  if (body.parentId) {
    const parent = await prisma.documentFolder.findFirst({ where: { id: body.parentId, space: body.space, employeeId: employeeId ?? null } });
    if (!parent) throw new HttpError(400, 'The parent folder is not in this place');
  }
  await assertSameName(body.space, employeeId, body.parentId, body.name);
  const row = await prisma.documentFolder.create({ data: { name: body.name, space: body.space, employeeId: employeeId ?? null, parentId: body.parentId ?? null, createdById: user.id } });
  await audit({ actorId: user.id, action: 'FOLDER_CREATE', entity: 'DocumentFolder', entityId: row.id, after: { name: row.name, space: row.space }, ip });
  return row;
}

export async function updateFolder(id, body, user, ip) {
  const folder = await prisma.documentFolder.findUnique({ where: { id } });
  if (!folder) throw new HttpError(404, 'Folder not found');
  assertWrite(folder.space, user);
  const newParent = body.parentId !== undefined ? body.parentId : folder.parentId;
  if (body.parentId) {
    const target = await prisma.documentFolder.findFirst({ where: { id: body.parentId, space: folder.space, employeeId: folder.employeeId } });
    if (!target) throw new HttpError(400, 'The destination is not in this place');
    // A folder cannot move into itself or into one of its own subfolders.
    if ((await ancestorsOf(target)).some((c) => c.id === id)) throw new HttpError(400, 'A folder cannot be moved inside itself');
  }
  await assertSameName(folder.space, folder.employeeId, newParent, body.name ?? folder.name, id);
  const data = {};
  if (body.name !== undefined) data.name = body.name;
  if (body.parentId !== undefined) data.parentId = body.parentId ?? null;
  const row = await prisma.documentFolder.update({ where: { id }, data });
  await audit({ actorId: user.id, action: 'FOLDER_UPDATE', entity: 'DocumentFolder', entityId: id, after: { fields: Object.keys(data) }, ip });
  return row;
}

export async function deleteFolder(id, user, ip) {
  const folder = await prisma.documentFolder.findUnique({
    where: { id }, include: { _count: { select: { children: true, documents: { where: { deletedAt: null } } } } },
  });
  if (!folder) throw new HttpError(404, 'Folder not found');
  assertWrite(folder.space, user);
  if (folder._count.children || folder._count.documents) throw new HttpError(409, 'This folder is not empty. Move or delete what is inside first.');
  await prisma.documentFolder.delete({ where: { id } });
  await audit({ actorId: user.id, action: 'FOLDER_DELETE', entity: 'DocumentFolder', entityId: id, ip });
}

// Rename or move a file. A file can only move within its own place (company, one person's, or classified).
export async function updateDocument(id, body, user, ip) {
  const doc = await prisma.document.findFirst({ where: { id, deletedAt: null } });
  if (!doc || doc.candidateId || (doc.classified && !can(user, 'documents.classified'))) throw new HttpError(404, 'Document not found');
  const space = spaceOfDocument(doc);
  assertWrite(space, user);
  const data = {};
  if (body.title !== undefined) data.title = body.title;
  if (body.folderId !== undefined) {
    if (body.folderId) {
      const folder = await prisma.documentFolder.findUnique({ where: { id: body.folderId } });
      if (!folder || folder.space !== space || (folder.employeeId ?? null) !== (doc.employeeId ?? null)) throw new HttpError(400, 'That folder is not in this place');
    }
    data.folderId = body.folderId ?? null;
  }
  const row = await prisma.document.update({ where: { id }, data, select: LIST_SELECT });
  await audit({ actorId: user.id, action: 'DOCUMENT_UPDATE', entity: 'Document', entityId: id, after: { fields: Object.keys(data) }, ip });
  return shape(row, todayUTC());
}
