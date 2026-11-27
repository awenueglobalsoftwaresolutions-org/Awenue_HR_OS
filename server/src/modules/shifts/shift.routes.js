import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireAnyPermission, requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './shift.service.js';
import * as v from './shift.validation.js';

const run = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };
const anyRead = requireAnyPermission('shifts.read', 'shifts.manage');
const manage = requirePermission('shifts.manage');

export const shiftRouter = Router();
shiftRouter.use(authenticate);
shiftRouter.get('/', anyRead, validate(v.shiftListQuery, 'query'), run(async (req, res) => res.json(await svc.listShifts(req.query.includeInactive))));
shiftRouter.post('/', manage, validate(v.shiftSchema), run(async (req, res) => res.status(201).json(await svc.createShift(req.body, req.user, req.ip))));
shiftRouter.patch('/:id', manage, validate(v.updateShiftSchema), run(async (req, res) => res.json(await svc.updateShift(req.params.id, req.body, req.user, req.ip))));

export const scheduleRouter = Router();
scheduleRouter.use(authenticate);
scheduleRouter.get('/roster', anyRead, validate(v.rosterQuery, 'query'), run(async (req, res) => res.json(await svc.roster(req.query))));
scheduleRouter.put('/assign', manage, validate(v.assignSchema), run(async (req, res) => res.json(await svc.assign(req.body, req.user, req.ip))));
scheduleRouter.get('/my', requirePermission('shifts.self'), validate(v.myRangeQuery, 'query'), run(async (req, res) => res.json(await svc.myRange(req.user, req.query.from, req.query.to))));
