import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { resolveEffectiveActor } from '../middleware/auth';
import {
  createCategory,
  listCategories,
  updateCategory,
} from '../services/categories.service';
import {
  categoryCreateSchema,
  categoryUpdateSchema,
} from '../validation/schemas';

export function createCategoriesRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const includeInactive = req.query.includeInactive === 'true';
      const rows = await listCategories(ctx, includeInactive);
      res.json({ categories: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      await resolveEffectiveActor(ctx, req, 'canManageProducts');
      const parsed = categoryCreateSchema.parse(req.body);
      const created = await createCategory(ctx, parsed);
      res.status(201).json({ category: created });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      await resolveEffectiveActor(ctx, req, 'canManageProducts');
      const parsed = categoryUpdateSchema.parse(req.body);
      const updated = await updateCategory(ctx, req.params.id, parsed);
      res.json({ category: updated });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
