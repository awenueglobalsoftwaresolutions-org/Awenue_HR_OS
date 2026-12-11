import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../../config/db.js';
import { env } from '../../config/env.js';
import { HttpError } from '../../middleware/error.js';
import { audit } from '../../shared/audit/audit.service.js';

// Dummy hash so unknown emails cost the same as wrong passwords (timing).
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

export async function login({ email, password }, ip) {
  const user = await prisma.user.findUnique({
    where: { email },
    include: {
      role: { include: { permissions: { include: { permission: true } } } },
      employee: { select: { id: true, firstName: true, lastName: true, deletedAt: true } },
    },
  });
  const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid || !user.isActive) {
    await audit({ action: 'LOGIN_FAILED', entity: 'User', entityId: user?.id ?? null, after: { email }, ip });
    throw new HttpError(401, 'Invalid email or password');
  }
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit({ actorId: user.id, action: 'LOGIN', entity: 'User', entityId: user.id, ip });

  const emp = user.employee && !user.employee.deletedAt ? user.employee : null;
  const token = jwt.sign({ sub: user.id }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
  return {
    token,
    user: {
      id: user.id,
      email: user.email,
      role: user.role.name,
      employeeId: emp?.id ?? null,
      name: emp ? `${emp.firstName} ${emp.lastName}` : null,
      permissions: user.role.permissions.map((rp) => rp.permission.key),
    },
  };
}

export const logout = (user, ip) =>
  audit({ actorId: user.id, action: 'LOGOUT', entity: 'User', entityId: user.id, ip });

export async function changePassword(userId, { currentPassword, newPassword }, ip) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) throw new HttpError(400, 'Current password is incorrect');
  if (currentPassword === newPassword) throw new HttpError(400, 'New password must be different from the current one');
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(newPassword, 12), passwordChangedAt: new Date() } });
  await audit({ actorId: userId, action: 'PASSWORD_CHANGE', entity: 'User', entityId: userId, ip });
  // Other sessions are invalidated by passwordChangedAt; hand back a fresh token for this one.
  return { token: jwt.sign({ sub: userId }, env.jwtSecret, { expiresIn: env.jwtExpiresIn }) };
}
