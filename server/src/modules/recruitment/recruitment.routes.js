import express, { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import { MAX_BYTES, contentDisposition } from '../documents/document.logic.js';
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
router.post('/applications/:id/offers', manage, validate(v.offerSchema), run(async (req, res) => res.status(201).json(await svc.createOffer(req.params.id, req.body, req.user, req.ip))));

// Offers
router.post('/offers/:id', manage, validate(v.offerActionSchema), run(async (req, res) => res.json(await svc.moveOffer(req.params.id, req.body.action, req.user, req.ip))));

// Candidates
router.get('/candidates/:id', read, run(async (req, res) => res.json(await svc.getCandidate(req.params.id))));
router.patch('/candidates/:id', manage, validate(v.candidateUpdateSchema), run(async (req, res) => res.json(await svc.updateCandidate(req.params.id, req.body, req.user, req.ip))));
router.post('/candidates/:id/resume', manage, express.raw({ type: () => true, limit: MAX_BYTES }), validate(v.resumeQuery, 'query'), run(async (req, res) => {
  res.status(201).json(await svc.uploadResume(req.params.id, req.body, req.query.fileName, req.user, req.ip));
}));
router.delete('/candidates/:id/resume/:docId', manage, run(async (req, res) => { await svc.removeResume(req.params.id, req.params.docId, req.user, req.ip); res.status(204).end(); }));

// Interviews (interviewers see their own; feedback and scorecards are checked in the service)
router.get('/interviews/mine', read, run(async (req, res) => res.json(await svc.myInterviews(req.user))));
router.patch('/interviews/:id', read, validate(v.feedbackSchema), run(async (req, res) => res.json(await svc.submitFeedback(req.params.id, req.body, req.user, req.ip))));

// Reports
router.get('/reports', read, validate(v.reportQuery, 'query'), run(async (req, res) => res.json(await svc.hiringReport(req.query))));

export default router;
