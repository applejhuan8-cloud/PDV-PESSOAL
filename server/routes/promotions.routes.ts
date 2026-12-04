import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { resolveEffectiveActor } from '../middleware/auth';
import {
  createPromotion,
  evaluateCartPromotionsPreview,
  getPromotionById,
  listPromotions,
  updatePromotion,
} from '../services/promotions.service';
import {
  promotionCreateSchema,
  promotionEvaluateSchema,
  promotionUpdateSchema,
} from '../validation/schemas';

export function createPromotionsRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const activeOnly = req.query.activeOnly === 'true';
      const promotions = await listPromotions(ctx, { activeOnly });
      res.json({ promotions });
    } catch (err) {
      next(err);
    }
  });

  router.post('/evaluate', async (req, res, next) => {
    try {
      const parsed = promotionEvaluateSchema.parse(req.body);
      const evaluation = await evaluateCartPromotionsPreview(ctx, parsed);
      res.json({ evaluation });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const promotion = await getPromotionById(ctx, req.params.id);
      res.json({ promotion });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = promotionCreateSchema.parse(req.body);
      const actor = await resolveEffectiveActor(
        ctx,
        req,
        'canManagePromotions',
        parsed.operatorId
      );
      const promotion = await createPromotion(ctx, {
        ...parsed,
        operatorId: actor?.id ?? parsed.operatorId ?? req.header('x-operator-id') ?? null,
      });
      res.status(201).json({ promotion });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const parsed = promotionUpdateSchema.parse(req.body);
      const actor = await resolveEffectiveActor(
        ctx,
        req,
        'canManagePromotions',
        parsed.operatorId
      );
      const promotion = await updatePromotion(ctx, req.params.id, {
        ...parsed,
        operatorId: actor?.id ?? parsed.operatorId ?? req.header('x-operator-id') ?? null,
      });
      res.json({ promotion });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const parsed = promotionUpdateSchema.parse(req.body);
      const actor = await resolveEffectiveActor(
        ctx,
        req,
        'canManagePromotions',
        parsed.operatorId
      );
      const promotion = await updatePromotion(ctx, req.params.id, {
        ...parsed,
        operatorId: actor?.id ?? parsed.operatorId ?? req.header('x-operator-id') ?? null,
      });
      res.json({ promotion });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
