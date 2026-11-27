import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { changePasswordSchema, loginSchema } from './auth.validation.js';
import * as service from './auth.service.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  skipSuccessfulRequests: true, // only failed sign-ins count, so a shared office IP is not locked out by normal use
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Try again later.' },
});

router.post('/login', loginLimiter, validate(loginSchema), async (req, res, next) => {
  try { res.json(await service.login(req.body, req.ip)); } catch (e) { next(e); }
});

router.get('/me', authenticate, (req, res) => res.json({ user: req.user }));

// JWTs are stateless: the client discards the token; the server records the event.
router.post('/logout', authenticate, async (req, res, next) => {
  try { await service.logout(req.user, req.ip); res.status(204).end(); } catch (e) { next(e); }
});

router.post('/change-password', authenticate, validate(changePasswordSchema), async (req, res, next) => {
  try { res.json(await service.changePassword(req.user.id, req.body, req.ip)); } catch (e) { next(e); }
});

export default router;
