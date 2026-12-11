import bcrypt from 'bcryptjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { prisma } from '../../config/db.js';
import { HttpError } from '../../middleware/error.js';
import { audit } from '../../shared/audit/audit.service.js';
import { getEmployeeIdPrefix } from '../../shared/settings/settings.service.js';
import { onLeaveTodayIds } from './employee.export.js';
import { completeness } from './employee.logic.js';

const SENSITIVE = ['dateOfBirth', 'gender', 'address'];
const person = { id: true, employeeCode: true, firstName: true, lastName: true };

const include = {
  department: { select: { id: true, name: true } },
  designation: { select: { id: true, title: true } },
  team: { select: { id: true, name: true } },
  location: { select: { id: true, name: true } },
  manager: { select: person },
  user: { select: { id: true, email: true, isActive: true, role: { select: { name: true } } } },
};

// Confidential fields are only returned to people who can edit employees, or to the employee themselves.
export function present(emp, user) {
  const { photoKey, photoMime, photoUpdatedAt, ...base } = emp;
  const out = { ...base, hasPhoto: !!photoKey, photoVersion: photoUpdatedAt ? new Date(photoUpdatedAt).getTime() : null };
  if ((emp.userId && emp.userId === user.id) || user.permissions.includes('employees.update')) return out;
  const copy = { ...out };
  for (const k of SENSITIVE) delete copy[k];
  return copy;
}

const mustFind = async (id, extra = {}) => {
  const emp = await prisma.employee.findFirst({ where: { id, deletedAt: null }, include: { ...include, ...extra } });
  if (!emp) throw new HttpError(404, 'Employee not found');
  return emp;
};

async function nextCode(tx) {
  const row = await tx.counter.upsert({
    where: { key: 'employee' }, update: { value: { increment: 1 } }, create: { key: 'employee', value: 1 },
  });
  return `${await getEmployeeIdPrefix(tx)}${String(row.value).padStart(4, '0')}`;
}

async function assertEmailFree(email, { employeeId, userId, checkUser }) {
  const e = await prisma.employee.findFirst({ where: { workEmail: email, ...(employeeId && { NOT: { id: employeeId } }) } });
  if (e) throw new HttpError(409, 'An employee with this email already exists');
  if (checkUser) {
    const u = await prisma.user.findFirst({ where: { email, ...(userId && { NOT: { id: userId } }) } });
    if (u) throw new HttpError(409, 'A login with this email already exists');
  }
}

// Validates department/designation/location/team/manager references on the merged record.
async function validateRefs(m, selfId, managerChanged) {
  for (const [field, model] of [['departmentId', 'department'], ['designationId', 'designation'], ['locationId', 'location']]) {
    if (m[field] && !(await prisma[model].findFirst({ where: { id: m[field], deletedAt: null } }))) {
      throw new HttpError(400, `Selected ${model} not found`);
    }
  }
  if (m.teamId) {
    const team = await prisma.team.findFirst({ where: { id: m.teamId, deletedAt: null } });
    if (!team) throw new HttpError(400, 'Selected team not found');
    if (team.departmentId !== m.departmentId) throw new HttpError(400, 'Team does not belong to the selected department');
  }
  if (m.managerId) {
    if (selfId && m.managerId === selfId) throw new HttpError(400, 'An employee cannot report to themselves');
    const mgr = await prisma.employee.findFirst({ where: { id: m.managerId, deletedAt: null } });
    if (!mgr) throw new HttpError(400, 'Reporting manager not found');
    if (!mgr.isActive && managerChanged) throw new HttpError(400, 'Reporting manager is inactive');
    let cur = mgr.managerId; // walk up: reaching this employee would create a loop
    for (let i = 0; selfId && cur && i < 100; i += 1) {
      if (cur === selfId) throw new HttpError(400, 'This would create a reporting loop');
      cur = (await prisma.employee.findUnique({ where: { id: cur }, select: { managerId: true } }))?.managerId;
    }
  }
}

const changed = (before, data) => {
  const norm = (v) => (v instanceof Date ? v.toISOString() : v ?? null);
  const keys = Object.keys(data).filter((k) => data[k] !== undefined && norm(before[k]) !== norm(data[k]));
  return { before: Object.fromEntries(keys.map((k) => [k, norm(before[k])])), after: Object.fromEntries(keys.map((k) => [k, norm(data[k])])) };
};

export async function list(query, user) {
  const where = { deletedAt: null };
  for (const f of ['departmentId', 'designationId', 'teamId', 'locationId', 'managerId', 'category']) if (query[f]) where[f] = query[f];
  if (query.status) where.isActive = query.status === 'active';
  const tokens = (query.q || '').split(/\s+/).filter(Boolean);
  if (tokens.length) {
    where.AND = tokens.map((t) => ({
      OR: ['firstName', 'lastName', 'employeeCode', 'workEmail'].map((f) => ({ [f]: { contains: t, mode: 'insensitive' } })),
    }));
  }
  const [items, total] = await Promise.all([
    prisma.employee.findMany({ where, include, orderBy: { employeeCode: 'asc' }, skip: (query.page - 1) * query.limit, take: query.limit }),
    prisma.employee.count({ where }),
  ]);
  const off = await onLeaveTodayIds(items.map((e) => e.id));
  return { items: items.map((e) => ({ ...present(e, user), onLeaveToday: off.has(e.id) })), total, page: query.page, limit: query.limit };
}

export async function get(id, user) {
  const emp = await mustFind(id, {
    reports: { where: { deletedAt: null }, select: { ...person, isActive: true }, orderBy: { employeeCode: 'asc' } },
  });
  // Completeness is only shown to people who can edit this profile (or to the employee), so it cannot leak hidden fields.
  const canSee = user.permissions.includes('employees.update') || emp.userId === user.id;
  return { ...present(emp, user), ...(canSee && { completeness: completeness(emp) }) };
}

export async function create(data, user, ip) {
  const { account, ...emp } = data;
  if (account && !user.permissions.includes('users.manage')) throw new HttpError(403, 'Forbidden: creating a login needs users.manage');
  await validateRefs(emp, null, true);
  await assertEmailFree(emp.workEmail, { checkUser: !!account });
  let passwordHash;
  if (account) {
    if (!(await prisma.role.findUnique({ where: { id: account.roleId } }))) throw new HttpError(400, 'Role not found');
    passwordHash = await bcrypt.hash(account.password, 12);
  }
  const row = await prisma.$transaction(async (tx) => {
    const userId = account ? (await tx.user.create({ data: { email: emp.workEmail, passwordHash, roleId: account.roleId } })).id : null;
    const employeeCode = await nextCode(tx);
    return tx.employee.create({ data: { ...emp, employeeCode, userId, createdById: user.id, updatedById: user.id }, include });
  });
  await audit({ actorId: user.id, action: 'CREATE', entity: 'Employee', entityId: row.id, after: { ...emp, employeeCode: row.employeeCode, loginCreated: !!account }, ip });
  return present(row, user);
}

export async function update(id, data, user, ip) {
  const existing = await mustFind(id);
  const merged = { ...existing, ...data };
  await validateRefs(merged, id, data.managerId !== undefined && data.managerId !== existing.managerId);
  const emailChanged = data.workEmail && data.workEmail !== existing.workEmail;
  if (emailChanged) await assertEmailFree(data.workEmail, { employeeId: id, userId: existing.userId, checkUser: !!existing.userId });

  const row = await prisma.$transaction(async (tx) => {
    if (emailChanged && existing.userId) await tx.user.update({ where: { id: existing.userId }, data: { email: data.workEmail } });
    return tx.employee.update({ where: { id }, data: { ...data, updatedById: user.id }, include });
  });
  const diff = changed(existing, data);
  await audit({ actorId: user.id, action: 'UPDATE', entity: 'Employee', entityId: id, ...diff, ip });
  return present(row, user);
}

export async function setActive(id, active, user, ip) {
  const existing = await mustFind(id);
  if (!active && existing.userId === user.id) throw new HttpError(400, 'You cannot deactivate your own account');
  if (existing.isActive === active) return present(existing, user);
  const row = await prisma.$transaction(async (tx) => {
    if (existing.userId) await tx.user.update({ where: { id: existing.userId }, data: { isActive: active } });
    return tx.employee.update({ where: { id }, data: { isActive: active, updatedById: user.id }, include });
  });
  await audit({ actorId: user.id, action: active ? 'ACTIVATE' : 'DEACTIVATE', entity: 'Employee', entityId: id, ip });
  return present(row, user);
}

export async function createAccount(id, { roleId, password }, user, ip) {
  const existing = await mustFind(id);
  if (existing.userId) throw new HttpError(409, 'This employee already has a login');
  await assertEmailFree(existing.workEmail, { checkUser: true, employeeId: id });
  if (!(await prisma.role.findUnique({ where: { id: roleId } }))) throw new HttpError(400, 'Role not found');
  const passwordHash = await bcrypt.hash(password, 12);
  const row = await prisma.$transaction(async (tx) => {
    const u = await tx.user.create({ data: { email: existing.workEmail, passwordHash, roleId, isActive: existing.isActive } });
    return tx.employee.update({ where: { id }, data: { userId: u.id, updatedById: user.id }, include });
  });
  await audit({ actorId: user.id, action: 'ACCOUNT_CREATE', entity: 'Employee', entityId: id, after: { roleId }, ip });
  return present(row, user);
}

export const listRoles = () => prisma.role.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } });

// ---------- Profile photo: JPEG, PNG or WebP, up to 2 MB, kept outside the public folder
const PHOTO_DIR = process.env.PHOTO_DIR ? path.resolve(process.env.PHOTO_DIR) : path.resolve(process.cwd(), 'storage', 'photos');
const PHOTO_MAX = 2 * 1024 * 1024;
const PHOTO_TYPES = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
function photoExt(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return '.png';
  if (buf.length > 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return '.webp';
  return null;
}
async function canEditPerson(id, user) {
  if (user.permissions.includes('employees.update')) return;
  const mine = await prisma.employee.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } });
  if (mine?.id !== id) throw new HttpError(403, 'You can only change your own photo');
}

export async function setPhoto(id, buffer, user, ip) {
  await canEditPerson(id, user);
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new HttpError(400, 'Choose a photo to upload');
  if (buffer.length > PHOTO_MAX) throw new HttpError(413, 'Photo is too large (maximum 2 MB)');
  const ext = photoExt(buffer);
  if (!ext) throw new HttpError(400, 'Use a JPEG, PNG or WebP image');
  const emp = await prisma.employee.findFirst({ where: { id, deletedAt: null }, select: { id: true, photoKey: true } });
  if (!emp) throw new HttpError(404, 'Employee not found');
  const key = `${randomUUID()}${ext}`;
  await fs.mkdir(PHOTO_DIR, { recursive: true });
  await fs.writeFile(path.join(PHOTO_DIR, key), buffer, { flag: 'wx' });
  await prisma.employee.update({ where: { id }, data: { photoKey: key, photoMime: PHOTO_TYPES[ext], photoUpdatedAt: new Date() } });
  if (emp.photoKey) await fs.rm(path.join(PHOTO_DIR, emp.photoKey), { force: true });
  await audit({ actorId: user.id, action: 'EMPLOYEE_PHOTO_UPDATE', entity: 'Employee', entityId: id, ip });
  return { hasPhoto: true };
}

export async function getPhoto(id) {
  const emp = await prisma.employee.findFirst({ where: { id, deletedAt: null }, select: { photoKey: true, photoMime: true } });
  if (!emp?.photoKey) throw new HttpError(404, 'No photo');
  try {
    return { buffer: await fs.readFile(path.join(PHOTO_DIR, emp.photoKey)), mime: emp.photoMime };
  } catch (err) {
    if (err?.code === 'ENOENT') throw new HttpError(404, 'No photo');
    throw err;
  }
}

export async function removePhoto(id, user, ip) {
  await canEditPerson(id, user);
  const emp = await prisma.employee.findFirst({ where: { id, deletedAt: null }, select: { photoKey: true } });
  if (!emp) throw new HttpError(404, 'Employee not found');
  if (emp.photoKey) await fs.rm(path.join(PHOTO_DIR, emp.photoKey), { force: true });
  await prisma.employee.update({ where: { id }, data: { photoKey: null, photoMime: null, photoUpdatedAt: null } });
  await audit({ actorId: user.id, action: 'EMPLOYEE_PHOTO_REMOVE', entity: 'Employee', entityId: id, ip });
}
