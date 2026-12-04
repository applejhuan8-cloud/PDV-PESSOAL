import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { resolveEffectiveActor } from '../middleware/auth';
import {
  cancelSale,
  createSaleReturnOrExchange,
  listSaleReturns,
} from '../services/postSale.service';
import { createSale, getSaleById, listSales } from '../services/sales.service';
import { AppError } from '../utils/errors';
import {
  saleCancelSchema,
  saleCreateSchema,
  saleReturnCreateSchema,
} from '../validation/schemas';

export function createSalesRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const date = typeof req.query.date === 'string' ? req.query.date : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const customerId =
        typeof req.query.customerId === 'string' ? req.query.customerId : undefined;
      const rows = await listSales(ctx, { date, search, status, customerId });
      res.json({ sales: rows });
    } catch (err) {
      next(err);
    }
  });

  router.get('/returns', async (req, res, next) => {
    try {
      const saleId = typeof req.query.saleId === 'string' ? req.query.saleId : undefined;
      const returns = await listSaleReturns(ctx, { saleId });
      res.json({ returns });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const sale = await getSaleById(ctx, req.params.id);
      res.json({ sale });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = saleCreateSchema.parse(req.body);
      const actor = await resolveEffectiveActor(ctx, req, 'canSell', parsed.operatorId);
      const headerIdempotency = req.header('x-idempotency-key');
      const headerOperator = req.header('x-operator-id');
      const result = await createSale(ctx, {
        ...parsed,
        operatorId: actor?.id ?? parsed.operatorId ?? headerOperator ?? null,
        idempotencyKey: parsed.idempotencyKey ?? headerIdempotency ?? null,
      });
      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/returns', async (req, res, next) => {
    try {
      const parsed = saleReturnCreateSchema.parse(req.body);
      const actor = await resolveEffectiveActor(ctx, req, 'canRefundSale', parsed.operatorId);
      const headerIdempotency = req.header('x-idempotency-key');
      const headerOperator = req.header('x-operator-id');
      const result = await createSaleReturnOrExchange(ctx, req.params.id, {
        ...parsed,
        operatorId: actor?.id ?? parsed.operatorId ?? headerOperator ?? null,
        idempotencyKey: parsed.idempotencyKey ?? headerIdempotency ?? null,
      });
      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/cancel', async (req, res, next) => {
    try {
      const parsed = saleCancelSchema.parse(req.body);
      const actor = await resolveEffectiveActor(ctx, req, 'canCancelSale', parsed.operatorId);
      const headerIdempotency = req.header('x-idempotency-key');
      const headerOperator = req.header('x-operator-id');
      const result = await cancelSale(ctx, req.params.id, {
        ...parsed,
        operatorId: actor?.id ?? parsed.operatorId ?? headerOperator ?? null,
        idempotencyKey: parsed.idempotencyKey ?? headerIdempotency ?? null,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Explicitly block physical deletion or silent mutation of finalized sales
  router.delete('/:id', (_req, _res, next) => {
    next(
      new AppError(
        405,
        'SALE_IMMUTABLE',
        'Exclusão física de vendas não é permitida.'
      )
    );
  });

  router.put('/:id', (_req, _res, next) => {
    next(
      new AppError(
        405,
        'SALE_IMMUTABLE',
        'Alteração de vendas finalizadas não é permitida.'
      )
    );
  });

  router.patch('/:id', (_req, _res, next) => {
    next(
      new AppError(
        405,
        'SALE_IMMUTABLE',
        'Alteração de vendas finalizadas não é permitida.'
      )
    );
  });

  return router;
}
