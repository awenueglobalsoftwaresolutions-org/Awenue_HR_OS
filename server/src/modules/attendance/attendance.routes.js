import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireAnyPermission, requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './attendance.service.js';
import * as v from './attendance.validation.js';

const router = Router();
router.use(authenticate);
const run = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };
const self = requirePermission('attendance.self');
const view = requireAnyPermission('attendance.read', 'attendance.manage');
const manage = requirePermission('attendance.manage');
const decider = requireAnyPermission('attendance.approve', 'attendance.manage');

// Self service
router.get('/today', self, run(async (req, res) => res.json(await svc.today(req.user))));
router.post('/check-in', self, validate(v.checkSchema), run(async (req, res) => res.status(201).json(await svc.checkIn(req.user, req.body.note, req.ip))));
router.post('/check-out', self, validate(v.checkSchema), run(async (req, res) => res.json(await svc.checkOut(req.user, req.body.note, req.ip))));
router.get('/my-month', self, validate(v.myMonthQuery, 'query'), run(async (req, res) => res.json(await svc.myMonth(req.user, req.query.month))));

// Corrections
router.get('/corrections', self, validate(v.correctionListQuery, 'query'), run(async (req, res) => res.json(await svc.listCorrections(req.query, req.user))));
router.post('/corrections', self, validate(v.correctionSchema), run(async (req, res) => res.status(201).json(await svc.requestCorrection(req.body, req.user, req.ip))));
router.post('/corrections/:id/approve', decider, validate(v.decisionSchema), run(async (req, res) => res.json(await svc.decideCorrection(req.params.id, true, req.body.note, req.user, req.ip))));
router.post('/corrections/:id/reject', decider, validate(v.decisionSchema), run(async (req, res) => res.json(await svc.decideCorrection(req.params.id, false, req.body.note, req.user, req.ip))));

// HR
router.get('/daily', view, validate(v.dayQuery, 'query'), run(async (req, res) => res.json(await svc.dailyView(req.query, req.user))));
router.post('/manual', manage, validate(v.manualSchema), run(async (req, res) => res.json(await svc.manualEntry(req.body, req.user, req.ip))));
router.get('/report', view, validate(v.reportQuery, 'query'), run(async (req, res) => res.json(await svc.monthlyReport(req.query))));
router.get('/report.csv', view, validate(v.reportQuery, 'query'), run(async (req, res) => {
  const csv = await svc.monthlyCsv(req.query);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="attendance-${req.query.month}.csv"`);
  res.send(csv);
}));

export default router;
