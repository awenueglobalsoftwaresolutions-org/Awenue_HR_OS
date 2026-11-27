import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import * as svc from './dashboard.service.js';

const router = Router();
router.use(authenticate);
router.get('/', async (req, res, next) => {
  try {
    res.json(await svc.overview(req.user));
  } catch (error) {
    next(error);
  }
});

export default router;
