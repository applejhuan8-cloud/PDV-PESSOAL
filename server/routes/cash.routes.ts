import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { resolveEffectiveActor } from '../middleware/auth';
import {
  closeCashSession,
  createCashMovement,
  getActiveCashSession,
  getCashSessionById,
  getPaymentReconciliation,
  listCashMovements,
  listCashSessions,
  openCashSession,
} from '../services/cash.service';
import { AppError } from '../utils/errors';
import {
  cashMovementCreateSchema,
  cashSessionCloseSchema,
  cashSessionOpenSchema,
} from '../validation/schemas';

export function createCashRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/active', async (_req, res, next) => {
    try {
      const session = await getActiveCashSession(ctx);
      res.json({ session });
    } catch (err) {
      next(err);
    }
  });

  router.get('/movements', async (req, res, next) => {
    try {
      const cashSessionId =
        typeof req.query.cashSessionId === 'string' ? req.query.cashSessionId : undefined;
      const movementType =
        typeof req.query.movementType === 'string' ? req.query.movementType : undefined;
      const limit =
        typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;
      const movements = await listCashMovements(ctx, {
        cashSessionId,
        movementType,
        limit: Number.isFinite(limit) && (limit ?? 0) > 0 ? limit : undefined,
      });
      res.json({ movements });
    } catch (err) {
      next(err);
    }
  });

  router.get('/reconciliation', async (req, res, next) => {
    try {
      const cashSessionId =
        typeof req.query.cashSessionId === 'string' ? req.query.cashSessionId : undefined;
      const preset = typeof req.query.preset === 'string' ? req.query.preset : undefined;
      const startDate =
        typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
      const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
      const referenceDate =
        typeof req.query.referenceDate === 'string' ? req.query.referenceDate : undefined;
      const reconciliation = await getPaymentReconciliation(ctx, {
        cashSessionId,
        preset,
        startDate,
        endDate,
        referenceDate,
      });
      res.json({ reconciliation });
    } catch (err) {
      next(err);
    }
  });

  router.get('/', async (req, res, next) => {
    try {
      const status =
        req.query.status === 'open' || req.query.status === 'closed'
          ? req.query.status
          : 'all';
      const sessions = await listCashSessions(ctx, { status });
      res.json({ sessions });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const session = await getCashSessionById(ctx, req.params.id);
      res.json({ session });
    } catch (err) {
      next(err);
    }
  });

  router.post('/open', async (req, res, next) => {
    try {
      const parsed = cashSessionOpenSchema.parse(req.body);
      await resolveEffectiveActor(ctx, req, 'canOpenCloseCash');
      const result = await openCashSession(ctx, parsed);
      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/movements', async (req, res, next) => {
    try {
      const parsed = cashMovementCreateSchema.parse(req.body);
      await resolveEffectiveActor(ctx, req, 'canOpenCloseCash');
      const result = await createCashMovement(ctx, req.params.id, parsed);
      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/close', async (req, res, next) => {
    try {
      const parsed = cashSessionCloseSchema.parse(req.body);
      await resolveEffectiveActor(ctx, req, 'canOpenCloseCash');
      const result = await closeCashSession(ctx, req.params.id, parsed);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.put('/movements/:id', (_req, _res, next) => {
    next(
      new AppError(
        405,
        'IMMUTABLE_CASH_MOVEMENT',
        'Movimentações de caixa não podem ser alteradas. Utilize um ajuste compensatório.'
      )
    );
  });

  router.delete('/movements/:id', (_req, _res, next) => {
    next(
      new AppError(
        405,
        'IMMUTABLE_CASH_MOVEMENT',
        'Movimentações de caixa não podem ser excluídas.'
      )
    );
  });

  return router;
}
