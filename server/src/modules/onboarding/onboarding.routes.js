import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireAnyPermission, requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './onboarding.service.js';
import * as v from './onboarding.validation.js';

const router = Router();
router.use(authenticate);
const run = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };
const manage = requirePermission('onboarding.manage');
const self = requirePermission('onboarding.self');
const anyOnb = requireAnyPermission('onboarding.manage', 'onboarding.self');

router.get('/templates', manage, run(async (_req, res) => res.json(await svc.listTemplates())));
router.post('/templates', manage, validate(v.templateSchema), run(async (req, res) => res.status(201).json(await svc.createTemplate(req.body, req.user, req.ip))));
router.get('/templates/:id', manage, run(async (req, res) => res.json(await svc.getTemplate(req.params.id))));
router.patch('/templates/:id', manage, validate(v.updateTemplateSchema), run(async (req, res) => res.json(await svc.updateTemplate(req.params.id, req.body, req.user, req.ip))));
router.post('/templates/:id/duplicate', manage, run(async (req, res) => res.status(201).json(await svc.duplicateTemplate(req.params.id, req.user, req.ip))));

router.get('/plans', manage, validate(v.planQuery, 'query'), run(async (req, res) => res.json(await svc.listPlans(req.query))));
router.post('/plans', manage, validate(v.startSchema), run(async (req, res) => res.status(201).json(await svc.startPlan(req.body, req.user, req.ip))));
router.get('/plans/mine', self, run(async (req, res) => res.json(await svc.myPlan(req.user))));
router.get('/plans/:id', anyOnb, run(async (req, res) => res.json(await svc.getPlan(req.params.id, req.user))));
router.post('/plans/:id/cancel', manage, run(async (req, res) => res.json(await svc.cancelPlan(req.params.id, req.user, req.ip))));

router.get('/items/mine', self, validate(v.mineQuery, 'query'), run(async (req, res) => res.json(await svc.myItems(req.user, req.query.scope))));
router.patch('/items/:id', anyOnb, validate(v.itemUpdateSchema), run(async (req, res) => res.json(await svc.updateItem(req.params.id, req.body, req.user, req.ip))));

export default router;
