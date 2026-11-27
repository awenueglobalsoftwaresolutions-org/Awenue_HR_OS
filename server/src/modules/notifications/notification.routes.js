import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as svc from '../../shared/notifications/notification.service.js';

const router = Router();
router.use(authenticate); // every route only ever touches the signed-in user's own notifications
const run = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };

const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  unreadOnly: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
});

router.get('/', validate(listQuery, 'query'), run(async (req, res) => res.json(await svc.listForUser(req.user.id, req.query))));
router.get('/unread-count', run(async (req, res) => res.json({ count: await svc.unreadCount(req.user.id) })));
router.post('/read-all', run(async (req, res) => { await svc.markAllRead(req.user.id); res.status(204).end(); }));
router.post('/:id/read', run(async (req, res) => { await svc.markRead(req.user.id, req.params.id); res.status(204).end(); }));

export default router;
