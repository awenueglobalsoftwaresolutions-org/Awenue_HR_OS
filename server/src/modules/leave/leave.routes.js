import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireAnyPermission, requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './leave.service.js';
import * as v from './leave.validation.js';

const router = Router();
router.use(authenticate);
const run = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };
const anyLeave = requireAnyPermission('leave.self', 'leave.read', 'leave.approve', 'leave.manage');
const self = requirePermission('leave.self');
const decider = requireAnyPermission('leave.approve', 'leave.manage');
const manage = requirePermission('leave.manage');

// Leave types
router.get('/types', anyLeave, validate(v.typeListQuery, 'query'), run(async (req, res) => res.json(await svc.listTypes(req.query))));
router.post('/types', manage, validate(v.leaveTypeSchema), run(async (req, res) => res.status(201).json(await svc.createType(req.body, req.user, req.ip))));
router.patch('/types/:id', manage, validate(v.updateLeaveTypeSchema), run(async (req, res) => res.json(await svc.updateType(req.params.id, req.body, req.user, req.ip))));

// Holidays
router.get('/holidays', anyLeave, validate(v.holidayQuery, 'query'), run(async (req, res) => res.json(await svc.listHolidays(req.query.year))));
router.post('/holidays', manage, validate(v.holidaySchema), run(async (req, res) => res.status(201).json(await svc.createHoliday(req.body, req.user, req.ip))));
router.patch('/holidays/:id', manage, validate(v.updateHolidaySchema), run(async (req, res) => res.json(await svc.updateHoliday(req.params.id, req.body, req.user, req.ip))));
router.delete('/holidays/:id', manage, run(async (req, res) => { await svc.deleteHoliday(req.params.id, req.user, req.ip); res.status(204).end(); }));

// Balances
router.get('/my-balances', self, validate(v.myBalancesQuery, 'query'), run(async (req, res) => res.json(await svc.myBalances(req.user, req.query.year))));
router.get('/balances', manage, validate(v.balancesQuery, 'query'), run(async (req, res) => res.json(await svc.listBalances(req.query))));
router.patch('/balances/:id', manage, validate(v.adjustSchema), run(async (req, res) => res.json(await svc.adjustBalance(req.params.id, req.body, req.user, req.ip))));

// Requests
router.get('/calculate', self, validate(v.calculateQuery, 'query'), run(async (req, res) => res.json(await svc.calculate(req.query))));
router.get('/requests', anyLeave, validate(v.requestListQuery, 'query'), run(async (req, res) => res.json(await svc.list(req.query, req.user))));
router.post('/requests', self, validate(v.applySchema), run(async (req, res) => res.status(201).json(await svc.apply(req.body, req.user, req.ip))));
router.get('/requests/:id', anyLeave, run(async (req, res) => res.json(await svc.getOne(req.params.id, req.user))));
router.post('/requests/:id/approve', decider, validate(v.decisionSchema), run(async (req, res) => res.json(await svc.decide(req.params.id, 'APPROVED', req.body.note, req.user, req.ip))));
router.post('/requests/:id/reject', decider, validate(v.decisionSchema), run(async (req, res) => res.json(await svc.decide(req.params.id, 'REJECTED', req.body.note, req.user, req.ip))));
router.post('/requests/:id/cancel', anyLeave, run(async (req, res) => res.json(await svc.cancel(req.params.id, req.user, req.ip))));

export default router;
