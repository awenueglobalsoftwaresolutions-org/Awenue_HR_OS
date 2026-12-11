import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/db.js';
import { HttpError } from './error.js';

// Verifies the JWT, then loads the user + permissions fresh from the DB so that
// deactivation and role changes take effect immediately.
export async function authenticate(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new HttpError(401, 'Authentication required');

    let payload;
    try { payload = jwt.verify(token, env.jwtSecret); } catch { throw new HttpError(401, 'Invalid or expired token'); }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        role: { include: { permissions: { include: { permission: true } } } },
        employee: { select: { id: true, firstName: true, lastName: true, deletedAt: true } },
      },
    });
    if (!user || !user.isActive) throw new HttpError(401, 'Account unavailable');
    // Tokens issued before the last password change/reset are no longer valid.
    if (user.passwordChangedAt && payload.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
      throw new HttpError(401, 'Session expired, please sign in again');
    }

    const emp = user.employee && !user.employee.deletedAt ? user.employee : null;
    req.user = {
      id: user.id,
      email: user.email,
      role: user.role.name,
      employeeId: emp?.id ?? null,
      name: emp ? `${emp.firstName} ${emp.lastName}` : null,
      permissions: user.role.permissions.map((rp) => rp.permission.key),
    };
    next();
  } catch (e) { next(e); }
}
