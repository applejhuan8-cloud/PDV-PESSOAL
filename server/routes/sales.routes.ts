import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { createSale, getSaleById, listSales } from '../services/sales.service';
import { AppError } from '../utils/errors';
import { saleCreateSchema } from '../validation/schemas';

export function createSalesRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const date = typeof req.query.date === 'string' ? req.query.date : undefined;
      const rows = await listSales(ctx, { date });
      res.json({ sales: rows });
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
      const headerIdempotency = req.header('x-idempotency-key');
      const result = await createSale(ctx, {
        ...parsed,
        idempotencyKey: parsed.idempotencyKey ?? headerIdempotency ?? null,
      });
      res.status(result.deduplicated ? 200 : 201).json(result);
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
