import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { getEffectiveOperatorId, resolveEffectiveActor } from '../middleware/auth';
import {
  getAllSettings,
  getCommercialSettings,
  getSetting,
  updateCommercialSettings,
  upsertSetting,
} from '../services/settings.service';
import { commercialSettingsSchema, settingUpdateSchema } from '../validation/schemas';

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

  router.get('/commercial', async (_req, res, next) => {
    try {
      const settings = await getCommercialSettings(ctx);
      res.json({ settings });
    } catch (err) {
      next(err);
    }
  });

  router.put('/commercial', async (req, res, next) => {
    try {
      const parsed = commercialSettingsSchema.parse(req.body);
      const actor = await resolveEffectiveActor(
        ctx,
        req,
        'canManageSettings',
        parsed.operatorId ?? null
      );
      const settings = await updateCommercialSettings(ctx, {
        ...parsed,
        operatorId: actor?.id ?? getEffectiveOperatorId(req, parsed.operatorId ?? null),
      });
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
      await resolveEffectiveActor(ctx, req, 'canManageSettings');
      const saved = await upsertSetting(ctx, req.params.key, parsed.value);
      res.json(saved);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
