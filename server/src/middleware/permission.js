import { HttpError } from './error.js';

// Server-side authorization. Usage: router.post('/', requirePermission('employees.create'), ...)
export const requirePermission = (...keys) => (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'Authentication required'));
  const ok = keys.every((k) => req.user.permissions.includes(k));
  return ok ? next() : next(new HttpError(403, 'Forbidden'));
};

// Passes when the user holds at least one of the given permissions.
export const requireAnyPermission = (...keys) => (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'Authentication required'));
  return keys.some((k) => req.user.permissions.includes(k)) ? next() : next(new HttpError(403, 'Forbidden'));
};
