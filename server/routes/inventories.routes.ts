import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { getEffectiveOperatorId, resolveEffectiveActor } from '../middleware/auth';
import {
  approveInventoryCount,
  createInventoryCount,
  getInventoryCountById,
  getInventoryDivergenceReport,
  listInventoryCounts,
  updateInventoryCountItems,
} from '../services/inventoryCounts.service';
import {
  inventoryCountApproveSchema,
  inventoryCountCreateSchema,
  inventoryCountItemsUpdateSchema,
} from '../validation/schemas';

export function createInventoriesRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const inventoryCounts = await listInventoryCounts(ctx);
      res.json({ inventoryCounts });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/divergence-report', async (req, res, next) => {
    try {
      const report = await getInventoryDivergenceReport(ctx, req.params.id);
      res.json(report);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const inventoryCount = await getInventoryCountById(ctx, req.params.id);
      res.json({ inventoryCount });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = inventoryCountCreateSchema.parse(req.body);
      await resolveEffectiveActor(ctx, req, 'canAdjustStock');
      const inventoryCount = await createInventoryCount(ctx, parsed);
      res.status(201).json({ inventoryCount });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id/items', async (req, res, next) => {
    try {
      const parsed = inventoryCountItemsUpdateSchema.parse(req.body);
      const actor = await resolveEffectiveActor(ctx, req, 'canAdjustStock');
      const inventoryCount = await updateInventoryCountItems(ctx, req.params.id, {
        ...parsed,
        responsible: parsed.responsible ?? actor?.name ?? null,
      });
      res.json({ inventoryCount });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/approve', async (req, res, next) => {
    try {
      const parsed = inventoryCountApproveSchema.parse(req.body);
      const headerIdempotency = req.header('x-idempotency-key');
      const actor = await resolveEffectiveActor(
        ctx,
        req,
        'canApproveInventory',
        parsed.operatorId ?? null
      );
      const operatorId = actor?.id ?? getEffectiveOperatorId(req, parsed.operatorId ?? null);
      const result = await approveInventoryCount(ctx, req.params.id, {
        ...parsed,
        operatorId,
        idempotencyKey: parsed.idempotencyKey ?? headerIdempotency ?? null,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
