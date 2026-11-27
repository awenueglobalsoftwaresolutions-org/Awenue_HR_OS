import { prisma } from '../../config/db.js';

// Shared approval routing used by leave, attendance corrections and future approval flows.
export async function permissionUserIds(permissionKey, excludeUserId) {
  const users = await prisma.user.findMany({
    where: { isActive: true, role: { permissions: { some: { permission: { key: permissionKey } } } }, ...(excludeUserId && { NOT: { id: excludeUserId } }) },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

// Who should be asked to approve a request from `employee`: their active reporting manager,
// otherwise everyone holding the HR permission (never the requester).
export async function approverUserIds(employee, hrPermission) {
  if (employee.managerId) {
    const m = await prisma.employee.findUnique({ where: { id: employee.managerId }, select: { user: { select: { id: true, isActive: true } } } });
    if (m?.user?.isActive) return [m.user.id];
  }
  return permissionUserIds(hrPermission, employee.userId);
}
