import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireAnyPermission, requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './access.service.js';
import { resetPasswordSchema, roleSchema, updateRoleSchema, userListQuerySchema, userUpdateSchema } from './access.validation.js';

const router = Router();
router.use(authenticate);
const run = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };

router.get('/permissions', requirePermission('roles.manage'), run(async (_req, res) => res.json(await svc.listPermissions())));
router.get('/roles', requireAnyPermission('roles.manage', 'users.read'), run(async (_req, res) => res.json(await svc.listRoles())));
router.post('/roles', requirePermission('roles.manage'), validate(roleSchema), run(async (req, res) => res.status(201).json(await svc.createRole(req.body, req.user, req.ip))));
router.patch('/roles/:id', requirePermission('roles.manage'), validate(updateRoleSchema), run(async (req, res) => res.json(await svc.updateRole(req.params.id, req.body, req.user, req.ip))));
router.delete('/roles/:id', requirePermission('roles.manage'), run(async (req, res) => { await svc.deleteRole(req.params.id, req.user, req.ip); res.status(204).end(); }));

router.get('/users', requirePermission('users.read'), validate(userListQuerySchema, 'query'), run(async (req, res) => res.json(await svc.listUsers(req.query))));
router.patch('/users/:id', requirePermission('users.manage'), validate(userUpdateSchema), run(async (req, res) => res.json(await svc.updateUser(req.params.id, req.body, req.user, req.ip))));
router.post('/users/:id/reset-password', requirePermission('users.manage'), validate(resetPasswordSchema), run(async (req, res) => { await svc.resetPassword(req.params.id, req.body.password, req.user, req.ip); res.status(204).end(); }));

export default router;
