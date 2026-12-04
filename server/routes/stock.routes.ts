import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { resolveEffectiveActor } from '../middleware/auth';
import {
  listStockMovements,
  registerStockMovement,
} from '../services/stock.service';
import { AppError } from '../utils/errors';
import { stockMovementCreateSchema } from '../validation/schemas';

export function createStockRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const productId =
        typeof req.query.productId === 'string' && req.query.productId.trim()
          ? req.query.productId.trim()
          : undefined;
      const movementType =
        typeof req.query.movementType === 'string' && req.query.movementType.trim()
          ? req.query.movementType.trim()
          : undefined;
      const startDate =
        typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
      const endDate =
        typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
      const limit =
        typeof req.query.limit === 'string' && !Number.isNaN(Number(req.query.limit))
          ? Number(req.query.limit)
          : undefined;

      const movements = await listStockMovements(ctx, {
        productId,
        movementType,
        startDate,
        endDate,
        limit,
      });
      res.json({ movements });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = stockMovementCreateSchema.parse(req.body);
      await resolveEffectiveActor(ctx, req, 'canAdjustStock');
      const result = await registerStockMovement(ctx, parsed);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', (_req, _res, next) => {
    next(
      new AppError(
        405,
        'IMMUTABLE_STOCK_HISTORY',
        'Movimentações de estoque são imutáveis. Registre um novo lançamento compensatório de correção.'
      )
    );
  });

  router.patch('/:id', (_req, _res, next) => {
    next(
      new AppError(
        405,
        'IMMUTABLE_STOCK_HISTORY',
        'Movimentações de estoque são imutáveis. Registre um novo lançamento compensatório de correção.'
      )
    );
  });

  router.delete('/:id', (_req, _res, next) => {
    next(
      new AppError(
        405,
        'IMMUTABLE_STOCK_HISTORY',
        'Exclusão física de movimentações de estoque não é permitida.'
      )
    );
  });

  return router;
}
