import express, { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './employee.service.js';
import { directoryCsv } from './employee.export.js';
import { accountSchema, createEmployeeSchema, listQuerySchema, updateEmployeeSchema } from './employee.validation.js';

const router = Router();
router.use(authenticate);
const run = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };

router.get('/lookup/roles', requirePermission('users.manage'), run(async (_req, res) => res.json(await svc.listRoles())));
// Declared before '/:id' so "export.csv" is not read as an employee id.
router.get('/export.csv', requirePermission('employees.read'), validate(listQuerySchema, 'query'), run(async (req, res) => {
  const csv = await directoryCsv(req.query);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="employees-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send('\uFEFF' + csv); // byte-order mark so Excel reads accents and symbols correctly
}));
router.get('/', requirePermission('employees.read'), validate(listQuerySchema, 'query'), run(async (req, res) => res.json(await svc.list(req.query, req.user))));
router.get('/:id', requirePermission('employees.read'), run(async (req, res) => res.json(await svc.get(req.params.id, req.user))));
// Photos: anyone signed in can see a colleague's photo (it is shown across the app); only the person or HR can change it.
router.get('/:id/photo', run(async (req, res) => {
  const { buffer, mime } = await svc.getPhoto(req.params.id);
  res.setHeader('Content-Type', mime);
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(buffer);
}));
router.post('/:id/photo', express.raw({ type: () => true, limit: 2 * 1024 * 1024 }), run(async (req, res) => res.status(201).json(await svc.setPhoto(req.params.id, req.body, req.user, req.ip))));
router.delete('/:id/photo', run(async (req, res) => { await svc.removePhoto(req.params.id, req.user, req.ip); res.status(204).end(); }));

router.post('/', requirePermission('employees.create'), validate(createEmployeeSchema), run(async (req, res) => res.status(201).json(await svc.create(req.body, req.user, req.ip))));
router.patch('/:id', requirePermission('employees.update'), validate(updateEmployeeSchema), run(async (req, res) => res.json(await svc.update(req.params.id, req.body, req.user, req.ip))));
router.post('/:id/deactivate', requirePermission('employees.deactivate'), run(async (req, res) => res.json(await svc.setActive(req.params.id, false, req.user, req.ip))));
router.post('/:id/activate', requirePermission('employees.deactivate'), run(async (req, res) => res.json(await svc.setActive(req.params.id, true, req.user, req.ip))));
router.post('/:id/account', requirePermission('users.manage'), validate(accountSchema), run(async (req, res) => res.status(201).json(await svc.createAccount(req.params.id, req.body, req.user, req.ip))));

export default router;
