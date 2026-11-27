import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './selfservice.service.js';
import { contactSchema } from './selfservice.validation.js';

const router = Router();
router.use(authenticate, requirePermission('profile.self'));
const run = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (error) { next(error); } };

router.get('/profile', run(async (req, res) => res.json(await svc.profile(req.user))));
router.patch('/profile', validate(contactSchema), run(async (req, res) => res.json(await svc.updateContact(req.body, req.user, req.ip))));

export default router;
