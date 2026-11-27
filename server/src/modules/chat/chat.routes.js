import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { sessionKey } from '../../middleware/limits.js';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './chat.service.js';
import * as v from './chat.validation.js';

const router = Router();
router.use(authenticate, requirePermission('chat.use'));
const run = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };
const sendLimiter = rateLimit({ windowMs: 60 * 1000, limit: 120, keyGenerator: sessionKey, standardHeaders: true, legacyHeaders: false, message: { error: 'You are sending messages too fast. Please wait a moment.' } });

router.get('/people', validate(v.peopleQuery, 'query'), run(async (req, res) => res.json(await svc.people(req.user, req.query.q))));
router.get('/unread', run(async (req, res) => res.json(await svc.unreadSummary(req.user))));

router.get('/conversations', run(async (req, res) => res.json(await svc.listConversations(req.user))));
router.post('/conversations', validate(v.createSchema), run(async (req, res) => res.status(201).json(await svc.createConversation(req.body, req.user, req.ip))));
router.get('/conversations/:id', run(async (req, res) => res.json(await svc.conversationInfo(req.params.id, req.user))));
router.patch('/conversations/:id', validate(v.renameSchema), run(async (req, res) => { await svc.renameGroup(req.params.id, req.body.title, req.user, req.ip); res.status(204).end(); }));

router.get('/conversations/:id/messages', validate(v.messagesQuery, 'query'), run(async (req, res) => res.json(await svc.getMessages(req.params.id, req.user, req.query))));
router.post('/conversations/:id/messages', sendLimiter, validate(v.sendSchema), run(async (req, res) => res.status(201).json(await svc.sendMessage(req.params.id, req.body, req.user))));
router.post('/conversations/:id/read', run(async (req, res) => { await svc.markRead(req.params.id, req.user); res.status(204).end(); }));

router.post('/conversations/:id/members', validate(v.addMembersSchema), run(async (req, res) => { await svc.addMembers(req.params.id, req.body.userIds, req.user, req.ip); res.status(204).end(); }));
router.delete('/conversations/:id/members/:userId', run(async (req, res) => { await svc.removeMember(req.params.id, req.params.userId, req.user, req.ip); res.status(204).end(); }));

router.delete('/messages/:id', run(async (req, res) => { await svc.deleteMessage(req.params.id, req.user, req.ip); res.status(204).end(); }));

export default router;
