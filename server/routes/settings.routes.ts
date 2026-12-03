import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { getAllSettings, getSetting, upsertSetting } from '../services/settings.service';
import { settingUpdateSchema } from '../validation/schemas';

export function createSettingsRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const settings = await getAllSettings(ctx);
      res.json({ settings });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:key', async (req, res, next) => {
    try {
      const value = await getSetting(ctx, req.params.key);
      res.json({ key: req.params.key, value });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:key', async (req, res, next) => {
    try {
      const parsed = settingUpdateSchema.parse(req.body);
      const saved = await upsertSetting(ctx, req.params.key, parsed.value);
      res.json(saved);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
