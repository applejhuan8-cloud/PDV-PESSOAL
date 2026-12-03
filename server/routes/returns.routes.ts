import { Router } from 'express';
import type { DatabaseContext } from '../db';
import {
  getPurchaseReturnById,
  listPurchaseReturns,
} from '../services/returns.service';

export function createReturnsRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const purchaseId =
        typeof req.query.purchaseId === 'string' && req.query.purchaseId.trim()
          ? req.query.purchaseId.trim()
          : undefined;
      const supplierId =
        typeof req.query.supplierId === 'string' && req.query.supplierId.trim()
          ? req.query.supplierId.trim()
          : undefined;

      const returns = await listPurchaseReturns(ctx, { purchaseId, supplierId });
      res.json({ returns });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const purchaseReturn = await getPurchaseReturnById(ctx, req.params.id);
      res.json({ purchaseReturn });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
