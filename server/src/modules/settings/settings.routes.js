import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import { getSettings, saveSettings } from '../../shared/settings/settings.service.js';
import { settingsSchema } from './settings.validation.js';

const router = Router();
router.use(authenticate);

// Company configuration is not confidential: any signed-in user can read it.
router.get('/', async (_req, res, next) => { try { res.json(await getSettings()); } catch (e) { next(e); } });
router.put('/', requirePermission('settings.manage'), validate(settingsSchema), async (req, res, next) => {
  try { res.json(await saveSettings(req.body, req.user, req.ip)); } catch (e) { next(e); }
});

export default router;
