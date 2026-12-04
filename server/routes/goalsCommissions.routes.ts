import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { resolveEffectiveActor } from '../middleware/auth';
import {
  approveCommission,
  createCommissionRule,
  createSalesGoal,
  getSellersRanking,
  listCommissionRules,
  listSalesCommissions,
  listSalesGoals,
  payCommission,
  updateCommissionRule,
  updateSalesGoal,
} from '../services/goalsCommissions.service';
import {
  commissionPaySchema,
  commissionRuleCreateSchema,
  commissionRuleUpdateSchema,
  salesGoalCreateSchema,
  salesGoalUpdateSchema,
} from '../validation/schemas';

export function createGoalsRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const activeOnly = req.query.activeOnly === 'true';
      const operatorId =
        typeof req.query.operatorId === 'string' ? req.query.operatorId : undefined;
      const goals = await listSalesGoals(ctx, { activeOnly, operatorId });
      res.json({ goals });
    } catch (err) {
      next(err);
    }
  });

  router.get('/ranking', async (req, res, next) => {
    try {
      const startDate =
        typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
      const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
      const ranking = await getSellersRanking(ctx, { startDate, endDate });
      res.json({ ranking });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = salesGoalCreateSchema.parse(req.body);
      const actor = await resolveEffectiveActor(ctx, req, 'canManageGoals');
      const goal = await createSalesGoal(ctx, parsed, actor);
      res.status(201).json({ goal });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const parsed = salesGoalUpdateSchema.parse(req.body);
      const actor = await resolveEffectiveActor(ctx, req, 'canManageGoals');
      const goal = await updateSalesGoal(ctx, req.params.id, parsed, actor);
      res.json({ goal });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export function createCommissionsRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/rules', async (_req, res, next) => {
    try {
      const rules = await listCommissionRules(ctx);
      res.json({ rules });
    } catch (err) {
      next(err);
    }
  });

  router.post('/rules', async (req, res, next) => {
    try {
      const parsed = commissionRuleCreateSchema.parse(req.body);
      const actor = await resolveEffectiveActor(ctx, req, 'canManageGoals');
      const rule = await createCommissionRule(ctx, parsed, actor);
      res.status(201).json({ rule });
    } catch (err) {
      next(err);
    }
  });

  router.put('/rules/:id', async (req, res, next) => {
    try {
      const parsed = commissionRuleUpdateSchema.parse(req.body);
      const actor = await resolveEffectiveActor(ctx, req, 'canManageGoals');
      const rule = await updateCommissionRule(ctx, req.params.id, parsed, actor);
      res.json({ rule });
    } catch (err) {
      next(err);
    }
  });

  router.get('/', async (req, res, next) => {
    try {
      const operatorId =
        typeof req.query.operatorId === 'string' ? req.query.operatorId : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const startDate =
        typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
      const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
      const commissions = await listSalesCommissions(ctx, {
        operatorId,
        status,
        startDate,
        endDate,
      });
      res.json({ commissions });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/approve', async (req, res, next) => {
    try {
      const actor = await resolveEffectiveActor(ctx, req, 'canApproveCommissions');
      const commission = await approveCommission(ctx, req.params.id, actor);
      res.json({ commission });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/pay', async (req, res, next) => {
    try {
      const parsed = commissionPaySchema.parse(req.body ?? {});
      const actor = await resolveEffectiveActor(ctx, req, 'canApproveCommissions');
      const commission = await payCommission(ctx, req.params.id, parsed, actor);
      res.json({ commission });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
