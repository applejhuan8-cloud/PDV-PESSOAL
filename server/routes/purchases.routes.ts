import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { resolveEffectiveActor } from '../middleware/auth';
import {
  cancelOrDeleteDraftPurchase,
  createPurchase,
  getPurchaseById,
  listPurchases,
  receivePurchase,
  updateDraftPurchase,
} from '../services/purchases.service';
import { createPurchaseReturn } from '../services/returns.service';
import {
  purchaseCreateSchema,
  purchaseReceiveSchema,
  purchaseReturnCreateSchema,
  purchaseUpdateSchema,
} from '../validation/schemas';

export function createPurchasesRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const statusParam = req.query.status;
      const status =
        statusParam === 'all' ||
        statusParam === 'draft' ||
        statusParam === 'received' ||
        statusParam === 'cancelled'
          ? statusParam
          : undefined;
      const supplierId =
        typeof req.query.supplierId === 'string' && req.query.supplierId.trim()
          ? req.query.supplierId.trim()
          : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;

      const purchases = await listPurchases(ctx, { status, supplierId, search });
      res.json({ purchases });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const purchase = await getPurchaseById(ctx, req.params.id);
      res.json({ purchase });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = purchaseCreateSchema.parse(req.body);
      const actor = await resolveEffectiveActor(ctx, req, 'canAdjustStock');
      const purchase = await createPurchase(ctx, { ...parsed, actor });
      res.status(201).json({ purchase });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const parsed = purchaseUpdateSchema.parse(req.body);
      await resolveEffectiveActor(ctx, req, 'canAdjustStock');
      const purchase = await updateDraftPurchase(ctx, req.params.id, parsed);
      res.json({ purchase });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const parsed = purchaseUpdateSchema.parse(req.body);
      await resolveEffectiveActor(ctx, req, 'canAdjustStock');
      const purchase = await updateDraftPurchase(ctx, req.params.id, parsed);
      res.json({ purchase });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/receive', async (req, res, next) => {
    try {
      const parsed = purchaseReceiveSchema.parse(req.body ?? {});
      const actor = await resolveEffectiveActor(ctx, req, 'canAdjustStock');
      const result = await receivePurchase(ctx, req.params.id, { ...parsed, actor });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/returns', async (req, res, next) => {
    try {
      const parsed = purchaseReturnCreateSchema.parse(req.body);
      await resolveEffectiveActor(ctx, req, 'canAdjustStock');
      const result = await createPurchaseReturn(ctx, req.params.id, parsed);
      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      await resolveEffectiveActor(ctx, req, 'canAdjustStock');
      const mode = req.query.mode === 'cancel' ? 'cancel' : 'delete';
      await cancelOrDeleteDraftPurchase(ctx, req.params.id, mode);
      res.json({ success: true, mode });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
