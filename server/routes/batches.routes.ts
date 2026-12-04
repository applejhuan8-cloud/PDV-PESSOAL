import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { resolveEffectiveActor } from '../middleware/auth';
import {
  adjustBatchStock,
  createBatch,
  getBatchesSummary,
  listBatches,
  listBatchMovements,
  updateBatch,
  type BatchExpiryStatus,
} from '../services/batches.service';
import {
  batchAdjustSchema,
  productBatchCreateSchema,
  productBatchUpdateSchema,
} from '../validation/schemas';

export function createBatchesRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const productId =
        typeof req.query.productId === 'string' ? req.query.productId : undefined;
      const statusParam = req.query.status;
      const status: 'all' | BatchExpiryStatus | undefined =
        statusParam === 'all' ||
        statusParam === 'expired' ||
        statusParam === 'expiring_soon' ||
        statusParam === 'valid' ||
        statusParam === 'empty'
          ? statusParam
          : undefined;
      const batches = await listBatches(ctx, { productId, status });
      res.json({ batches });
    } catch (err) {
      next(err);
    }
  });

  router.get('/summary', async (_req, res, next) => {
    try {
      const summary = await getBatchesSummary(ctx);
      res.json({ summary });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/movements', async (req, res, next) => {
    try {
      const movements = await listBatchMovements(ctx, req.params.id);
      res.json({ movements });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = productBatchCreateSchema.parse(req.body);
      const actor = await resolveEffectiveActor(ctx, req, 'canAdjustStock');
      const batch = await createBatch(ctx, parsed, actor);
      res.status(201).json({ batch });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/adjust', async (req, res, next) => {
    try {
      const parsed = batchAdjustSchema.parse(req.body);
      const actor = await resolveEffectiveActor(ctx, req, 'canAdjustStock');
      const batch = await adjustBatchStock(ctx, req.params.id, parsed, actor);
      res.json({ batch });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const parsed = productBatchUpdateSchema.parse(req.body);
      await resolveEffectiveActor(ctx, req, 'canAdjustStock');
      const batch = await updateBatch(ctx, req.params.id, parsed);
      res.json({ batch });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const parsed = productBatchUpdateSchema.parse(req.body);
      await resolveEffectiveActor(ctx, req, 'canAdjustStock');
      const batch = await updateBatch(ctx, req.params.id, parsed);
      res.json({ batch });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
