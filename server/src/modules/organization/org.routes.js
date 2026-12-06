import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './org.service.js';
import { update as updateEmployee } from '../employees/employee.service.js';
import { departmentSchema, designationSchema, locationSchema, teamSchema, listQuerySchema, moveDepartmentSchema, setManagerSchema } from './org.validation.js';

const router = Router();
router.use(authenticate);

const read = requirePermission('organization.read');
const manage = requirePermission('organization.manage');
// Restructuring the company (moving departments, changing reporting lines) is Super Admin only.
const restructure = requirePermission('org.restructure');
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

// Structure views
router.get('/tree', read, run(async (_req, res) => res.json(await svc.orgTree())));
router.get('/reporting-tree', read, run(async (_req, res) => res.json(await svc.reportingTree())));

// Structure edits (Super Admin). Cycle checks and audit logging live in the services being reused.
router.patch('/tree/departments/:id', restructure, validate(moveDepartmentSchema), run(async (req, res) => {
  res.json(await svc.departments.update(req.params.id, { parentId: req.body.parentId }, req.user, req.ip));
}));
router.patch('/tree/employees/:id/manager', restructure, validate(setManagerSchema), run(async (req, res) => {
  res.json(await updateEmployee(req.params.id, { managerId: req.body.managerId }, req.user, req.ip));
}));

export default router;
