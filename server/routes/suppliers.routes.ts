import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { resolveEffectiveActor } from '../middleware/auth';
import {
  archiveOrDeleteSupplier,
  createSupplier,
  getSupplierById,
  listSuppliers,
  updateSupplier,
} from '../services/suppliers.service';
import {
  supplierCreateSchema,
  supplierUpdateSchema,
} from '../validation/schemas';

export function createSuppliersRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const statusParam = req.query.status;
      const status =
        statusParam === 'active' || statusParam === 'inactive' || statusParam === 'all'
          ? statusParam
          : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const suppliers = await listSuppliers(ctx, { status, search });
      res.json({ suppliers });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const detail = await getSupplierById(ctx, req.params.id);
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = supplierCreateSchema.parse(req.body);
      await resolveEffectiveActor(ctx, req, 'canManageProducts');
      const supplier = await createSupplier(ctx, parsed);
      res.status(201).json({ supplier });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const parsed = supplierUpdateSchema.parse(req.body);
      await resolveEffectiveActor(ctx, req, 'canManageProducts');
      const supplier = await updateSupplier(ctx, req.params.id, parsed);
      res.json({ supplier });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const parsed = supplierUpdateSchema.parse(req.body);
      await resolveEffectiveActor(ctx, req, 'canManageProducts');
      const supplier = await updateSupplier(ctx, req.params.id, parsed);
      res.json({ supplier });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      await resolveEffectiveActor(ctx, req, 'canManageProducts');
      const hard = req.query.hard === 'true';
      const result = await archiveOrDeleteSupplier(ctx, req.params.id, { hard });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
