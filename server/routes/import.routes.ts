import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { resolveEffectiveActor } from '../middleware/auth';
import {
  getLegacyImportStatus,
  importLegacyLocalStorage,
} from '../services/import.service';
import { legacyImportSchema } from '../validation/schemas';

export function createImportRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/localstorage/status', async (_req, res, next) => {
    try {
      const status = await getLegacyImportStatus(ctx);
      res.json(status);
    } catch (err) {
      next(err);
    }
  });

  router.post('/localstorage', async (req, res, next) => {
    try {
      await resolveEffectiveActor(ctx, req, 'canManageSettings');
      const parsed = legacyImportSchema.parse(req.body);
      const status = await importLegacyLocalStorage(ctx, parsed);
      res.status(201).json(status);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
