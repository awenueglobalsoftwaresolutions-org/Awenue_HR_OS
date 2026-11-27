import bcrypt from 'bcryptjs';
import { prisma } from '../../config/db.js';
import { HttpError } from '../../middleware/error.js';
import { audit } from '../../shared/audit/audit.service.js';

const SYSTEM_ROLES = new Set(['Super Admin', 'HR Admin', 'Manager', 'Employee']);
const LOCKED_ROLE = 'Super Admin'; // always holds every permission; cannot be edited or removed

const roleInclude = { permissions: { select: { permission: { select: { key: true } } } }, _count: { select: { users: true } } };
const shapeRole = (r) => ({
  id: r.id, name: r.name, description: r.description,
  isSystem: SYSTEM_ROLES.has(r.name), locked: r.name === LOCKED_ROLE,
  permissions: r.permissions.map((p) => p.permission.key).sort(),
  userCount: r._count.users,
});

const mustRole = async (id) => {
  const r = await prisma.role.findUnique({ where: { id }, include: roleInclude });
  if (!r) throw new HttpError(404, 'Role not found');
  return r;
};

async function permissionIds(keys) {
  const rows = await prisma.permission.findMany({ where: { key: { in: keys } } });
  const unknown = keys.filter((k) => !rows.some((r) => r.key === k));
  if (unknown.length) throw new HttpError(400, `Unknown permission: ${unknown.join(', ')}`);
  return rows.map((r) => r.id);
}

export const listPermissions = async () => (await prisma.permission.findMany({ orderBy: { key: 'asc' } })).map((p) => p.key);
export const listRoles = async () => (await prisma.role.findMany({ include: roleInclude, orderBy: { name: 'asc' } })).map(shapeRole);

export async function createRole({ name, description, permissions }, actor, ip) {
  if (await prisma.role.findUnique({ where: { name } })) throw new HttpError(409, 'A role with this name already exists');
  const ids = await permissionIds(permissions);
  const role = await prisma.$transaction(async (tx) => {
    const r = await tx.role.create({ data: { name, description: description ?? null } });
    await tx.rolePermission.createMany({ data: ids.map((permissionId) => ({ roleId: r.id, permissionId })) });
    return r;
  });
  await audit({ actorId: actor.id, action: 'ROLE_CREATE', entity: 'Role', entityId: role.id, after: { name, permissions }, ip });
  return shapeRole(await mustRole(role.id));
}

export async function updateRole(id, data, actor, ip) {
  const before = shapeRole(await mustRole(id));
  if (before.locked) throw new HttpError(400, 'The Super Admin role cannot be modified');
  if (data.name !== undefined && data.name !== before.name) {
    if (before.isSystem) throw new HttpError(400, 'System roles cannot be renamed');
    if (await prisma.role.findUnique({ where: { name: data.name } })) throw new HttpError(409, 'A role with this name already exists');
  }
  const ids = data.permissions ? await permissionIds(data.permissions) : null;
  await prisma.$transaction(async (tx) => {
    await tx.role.update({ where: { id }, data: { ...(data.name !== undefined && { name: data.name }), ...(data.description !== undefined && { description: data.description }) } });
    if (ids) {
      await tx.rolePermission.deleteMany({ where: { roleId: id } });
      await tx.rolePermission.createMany({ data: ids.map((permissionId) => ({ roleId: id, permissionId })) });
    }
  });
  const after = shapeRole(await mustRole(id));
  const added = after.permissions.filter((p) => !before.permissions.includes(p));
  const removed = before.permissions.filter((p) => !after.permissions.includes(p));
  await audit({ actorId: actor.id, action: 'ROLE_UPDATE', entity: 'Role', entityId: id, before: { name: before.name }, after: { name: after.name, added, removed }, ip });
  return after;
}

export async function deleteRole(id, actor, ip) {
  const role = shapeRole(await mustRole(id));
  if (role.isSystem) throw new HttpError(400, 'System roles cannot be deleted');
  if (role.userCount) throw new HttpError(409, `Cannot delete: ${role.userCount} user(s) still have this role`);
  await prisma.$transaction([
    prisma.rolePermission.deleteMany({ where: { roleId: id } }),
    prisma.role.delete({ where: { id } }),
  ]);
  await audit({ actorId: actor.id, action: 'ROLE_DELETE', entity: 'Role', entityId: id, before: { name: role.name }, ip });
}

const userSelect = {
  id: true, email: true, isActive: true, lastLoginAt: true, createdAt: true,
  role: { select: { id: true, name: true } },
  employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true, isActive: true } },
};

export async function listUsers(query) {
  const where = {};
  if (query.roleId) where.roleId = query.roleId;
  if (query.status) where.isActive = query.status === 'active';
  const tokens = (query.q || '').split(/\s+/).filter(Boolean);
  if (tokens.length) {
    where.AND = tokens.map((t) => ({ OR: [
      { email: { contains: t, mode: 'insensitive' } },
      { employee: { is: { firstName: { contains: t, mode: 'insensitive' } } } },
      { employee: { is: { lastName: { contains: t, mode: 'insensitive' } } } },
      { employee: { is: { employeeCode: { contains: t, mode: 'insensitive' } } } },
    ] }));
  }
  const [items, total] = await Promise.all([
    prisma.user.findMany({ where, select: userSelect, orderBy: { email: 'asc' }, skip: (query.page - 1) * query.limit, take: query.limit }),
    prisma.user.count({ where }),
  ]);
  return { items, total, page: query.page, limit: query.limit };
}

export async function updateUser(id, data, actor, ip) {
  const target = await prisma.user.findUnique({ where: { id }, select: { ...userSelect } });
  if (!target) throw new HttpError(404, 'User not found');
  const roleChanging = data.roleId !== undefined && data.roleId !== target.role.id;
  const deactivating = data.isActive === false && target.isActive;

  if (id === actor.id && (roleChanging || data.isActive === false)) throw new HttpError(400, 'You cannot change your own role or deactivate your own account');
  let newRole = null;
  if (roleChanging) {
    newRole = await prisma.role.findUnique({ where: { id: data.roleId } });
    if (!newRole) throw new HttpError(400, 'Role not found');
  }
  if (target.role.name === LOCKED_ROLE && (roleChanging || deactivating)) {
    const others = await prisma.user.count({ where: { isActive: true, role: { name: LOCKED_ROLE }, NOT: { id } } });
    if (!others) throw new HttpError(400, 'There must always be at least one active Super Admin');
  }
  if (data.isActive === true && !target.isActive && target.employee && !target.employee.isActive) {
    throw new HttpError(409, 'This user belongs to an inactive employee. Activate the employee instead.');
  }
  const row = await prisma.user.update({ where: { id }, data: { ...(roleChanging && { roleId: data.roleId }), ...(data.isActive !== undefined && { isActive: data.isActive }) }, select: userSelect });
  await audit({
    actorId: actor.id, action: 'USER_UPDATE', entity: 'User', entityId: id, ip,
    before: { role: target.role.name, isActive: target.isActive }, after: { role: row.role.name, isActive: row.isActive },
  });
  return row;
}

export async function resetPassword(id, password, actor, ip) {
  if (!(await prisma.user.findUnique({ where: { id }, select: { id: true } }))) throw new HttpError(404, 'User not found');
  await prisma.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(password, 12), passwordChangedAt: new Date() } });
  await audit({ actorId: actor.id, action: 'PASSWORD_RESET', entity: 'User', entityId: id, ip });
}
