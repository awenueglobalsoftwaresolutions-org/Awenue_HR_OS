import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './recruitment.service.js';
import * as v from './recruitment.validation.js';

const router = Router();
router.use(authenticate);
const run = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };
const read = requirePermission('recruitment.read');
const manage = requirePermission('recruitment.manage');

// Openings
router.get('/openings', read, validate(v.openingListQuery, 'query'), run(async (req, res) => res.json(await svc.listOpenings(req.query))));
router.post('/openings', manage, validate(v.openingSchema), run(async (req, res) => res.status(201).json(await svc.createOpening(req.body, req.user, req.ip))));
router.get('/openings/:id', read, run(async (req, res) => res.json(await svc.getOpening(req.params.id))));
router.patch('/openings/:id', manage, validate(v.openingUpdateSchema), run(async (req, res) => res.json(await svc.updateOpening(req.params.id, req.body, req.user, req.ip))));
router.post('/openings/:id/applications', manage, validate(v.applySchema), run(async (req, res) => res.status(201).json(await svc.apply(req.params.id, req.body, req.user, req.ip))));

// Applications
router.get('/applications', read, validate(v.applicationQuery, 'query'), run(async (req, res) => res.json(await svc.listApplications(req.query))));
router.get('/applications/:id', read, run(async (req, res) => res.json(await svc.getApplication(req.params.id))));
router.post('/applications/:id/stage', manage, validate(v.stageSchema), run(async (req, res) => res.json(await svc.moveStage(req.params.id, req.body, req.user, req.ip))));
router.patch('/applications/:id/rating', manage, validate(v.ratingSchema), run(async (req, res) => res.json(await svc.setRating(req.params.id, req.body.rating, req.user, req.ip))));
router.post('/applications/:id/interviews', manage, validate(v.interviewSchema), run(async (req, res) => res.status(201).json(await svc.scheduleInterview(req.params.id, req.body, req.user, req.ip))));
router.post('/applications/:id/hire', manage, validate(v.hireSchema), run(async (req, res) => res.status(201).json(await svc.hire(req.params.id, req.body, req.user, req.ip))));

// Interviews (interviewers see their own; feedback is checked in the service)
router.get('/interviews/mine', read, run(async (req, res) => res.json(await svc.myInterviews(req.user))));
router.patch('/interviews/:id', read, validate(v.feedbackSchema), run(async (req, res) => res.json(await svc.submitFeedback(req.params.id, req.body, req.user, req.ip))));

export default router;
