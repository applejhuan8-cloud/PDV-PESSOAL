import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { resolveEffectiveActor } from '../middleware/auth';
import { adminResetPassword, hashPassword } from '../services/auth.service';
import {
  createOperator,
  getOperatorById,
  listAuditLogs,
  listOperators,
  updateOperator,
} from '../services/operators.service';
import {
  operatorCreateSchema,
  operatorResetPasswordSchema,
  operatorUpdateSchema,
} from '../validation/schemas';

export function createOperatorsRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const includeInactive = req.query.includeInactive === 'true';
      const operators = await listOperators(ctx, { includeInactive });
      res.json({ operators });
    } catch (err) {
      next(err);
    }
  });

  router.get('/audit-logs', async (req, res, next) => {
    try {
      await resolveEffectiveActor(ctx, req, 'canViewAuditLogs');
      const entityType =
        typeof req.query.entityType === 'string' ? req.query.entityType : undefined;
      const entityId =
        typeof req.query.entityId === 'string' ? req.query.entityId : undefined;
      const module = typeof req.query.module === 'string' ? req.query.module : undefined;
      const action = typeof req.query.action === 'string' ? req.query.action : undefined;
      const operatorId =
        typeof req.query.operatorId === 'string' ? req.query.operatorId : undefined;
      const outcome = typeof req.query.outcome === 'string' ? req.query.outcome : undefined;
      const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
      const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const limit =
        typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;
      const logs = await listAuditLogs(ctx, {
        entityType,
        entityId,
        module,
        action,
        operatorId,
        outcome,
        startDate,
        endDate,
        search,
        limit: Number.isFinite(limit) ? limit : undefined,
      });
      res.json({ logs });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const operator = await getOperatorById(ctx, req.params.id);
      res.json({ operator });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const actor = await resolveEffectiveActor(ctx, req, 'canManageUsers');
      const parsed = operatorCreateSchema.parse(req.body);
      const { password, ...rest } = parsed;
      const operator = await createOperator(
        ctx,
        {
          ...rest,
          passwordHash: password ? hashPassword(password) : null,
        },
        actor
      );
      res.status(201).json({ operator });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const actor = await resolveEffectiveActor(ctx, req, 'canManageUsers');
      const parsed = operatorUpdateSchema.parse(req.body);
      const operator = await updateOperator(ctx, req.params.id, parsed, actor);
      res.json({ operator });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const actor = await resolveEffectiveActor(ctx, req, 'canManageUsers');
      const parsed = operatorUpdateSchema.parse(req.body);
      const operator = await updateOperator(ctx, req.params.id, parsed, actor);
      res.json({ operator });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/reset-password', async (req, res, next) => {
    try {
      const actor = await resolveEffectiveActor(ctx, req, 'canManageUsers');
      const parsed = operatorResetPasswordSchema.parse(req.body);
      await adminResetPassword(
        ctx,
        req.params.id,
        parsed.newPassword,
        actor,
        parsed.reason ?? null
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
