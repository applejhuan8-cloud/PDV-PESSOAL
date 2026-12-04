import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { requirePermission } from '../middleware/auth';
import {
  createStandalonePayable,
  getPayableById,
  getPayablesSummary,
  listPayables,
  registerPayablePayment,
  type EffectivePayableStatus,
} from '../services/payables.service';
import {
  payableCreateSchema,
  payablePaymentSchema,
} from '../validation/schemas';

export function createPayablesRouter(ctx: DatabaseContext): Router {
  const router = Router();
  router.use(requirePermission(ctx, 'canViewFinancialReports'));

  // Register static /summary route before /:id
  router.get('/summary', async (req, res, next) => {
    try {
      const referenceDate =
        typeof req.query.referenceDate === 'string' ? req.query.referenceDate : undefined;
      const summary = await getPayablesSummary(ctx, referenceDate);
      res.json({ summary });
    } catch (err) {
      next(err);
    }
  });

  router.get('/', async (req, res, next) => {
    try {
      const statusParam = req.query.status;
      const status: 'all' | EffectivePayableStatus | undefined =
        statusParam === 'all' ||
        statusParam === 'pending' ||
        statusParam === 'partial' ||
        statusParam === 'paid' ||
        statusParam === 'overdue' ||
        statusParam === 'cancelled'
          ? statusParam
          : undefined;
      const supplierId =
        typeof req.query.supplierId === 'string' && req.query.supplierId.trim()
          ? req.query.supplierId.trim()
          : undefined;
      const purchaseId =
        typeof req.query.purchaseId === 'string' && req.query.purchaseId.trim()
          ? req.query.purchaseId.trim()
          : undefined;
      const dueStart = typeof req.query.dueStart === 'string' ? req.query.dueStart : undefined;
      const dueEnd = typeof req.query.dueEnd === 'string' ? req.query.dueEnd : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const referenceDate =
        typeof req.query.referenceDate === 'string' ? req.query.referenceDate : undefined;

      const payables = await listPayables(ctx, {
        status,
        supplierId,
        purchaseId,
        dueStart,
        dueEnd,
        search,
        referenceDate,
      });
      res.json({ payables });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const referenceDate =
        typeof req.query.referenceDate === 'string' ? req.query.referenceDate : undefined;
      const payable = await getPayableById(ctx, req.params.id, referenceDate);
      res.json({ payable });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = payableCreateSchema.parse(req.body);
      const payable = await createStandalonePayable(ctx, parsed);
      res.status(201).json({ payable });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/payments', async (req, res, next) => {
    try {
      const parsed = payablePaymentSchema.parse(req.body);
      const result = await registerPayablePayment(ctx, req.params.id, parsed);
      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
