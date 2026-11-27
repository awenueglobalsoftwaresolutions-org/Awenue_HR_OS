import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './org.service.js';
import { departmentSchema, designationSchema, locationSchema, teamSchema, listQuerySchema } from './org.validation.js';

const router = Router();
router.use(authenticate);

const read = requirePermission('organization.read');
const manage = requirePermission('organization.manage');
const run = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };

function mount(path, crud, schema) {
  router.get(path, read, validate(listQuerySchema, 'query'), run(async (req, res) => res.json(await crud.list(req.query))));
  router.get(`${path}/:id`, read, run(async (req, res) => res.json(await crud.get(req.params.id))));
  router.post(path, manage, validate(schema), run(async (req, res) => res.status(201).json(await crud.create(req.body, req.user, req.ip))));
  router.patch(`${path}/:id`, manage, validate(schema.partial()), run(async (req, res) => res.json(await crud.update(req.params.id, req.body, req.user, req.ip))));
  router.delete(`${path}/:id`, manage, run(async (req, res) => { await crud.remove(req.params.id, req.user, req.ip); res.status(204).end(); }));
}

mount('/departments', svc.departments, departmentSchema);
mount('/designations', svc.designations, designationSchema);
mount('/locations', svc.locations, locationSchema);
mount('/teams', svc.teams, teamSchema);
router.get('/hierarchy', read, run(async (_req, res) => res.json(await svc.hierarchy())));

export default router;
