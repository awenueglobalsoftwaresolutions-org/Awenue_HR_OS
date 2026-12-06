import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import * as svc from './dashboard.service.js';

const router = Router();
router.use(authenticate);
router.get('/', async (req, res, next) => {
  try {
    const raw = Number(req.query.range);
    const rangeDays = [7, 30, 90].includes(raw) ? raw : 30;
    res.json(await svc.overview(req.user, { rangeDays }));
  } catch (error) {
    next(error);
  }
});

export default router;
