import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './announcement.service.js';
import * as v from './announcement.validation.js';

const router = Router();
router.use(authenticate);
const run = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };
const read = requirePermission('announcements.read');
const manage = requirePermission('announcements.manage');

router.get('/', read, validate(v.feedQuery, 'query'), run(async (req, res) => res.json(await svc.feed(req.user.id, req.query))));
router.post('/read-all', read, run(async (req, res) => res.json(await svc.markAllRead(req.user.id))));
router.post('/:id/read', read, run(async (req, res) => { await svc.markRead(req.user.id, req.params.id); res.status(204).end(); }));
router.post('/:id/acknowledge', read, run(async (req, res) => { await svc.acknowledge(req.user.id, req.params.id); res.status(204).end(); }));

router.get('/manage', manage, validate(v.manageQuery, 'query'), run(async (req, res) => res.json(await svc.listAll(req.query))));
router.get('/manage/:id/stats', manage, run(async (req, res) => res.json(await svc.stats(req.params.id))));
router.post('/manage', manage, validate(v.announcementSchema), run(async (req, res) => res.status(201).json(await svc.create(req.body, req.user, req.ip))));
router.patch('/manage/:id', manage, validate(v.updateAnnouncementSchema), run(async (req, res) => res.json(await svc.update(req.params.id, req.body, req.user, req.ip))));
router.delete('/manage/:id', manage, run(async (req, res) => { await svc.remove(req.params.id, req.user, req.ip); res.status(204).end(); }));

export default router;
