import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { resolveEffectiveActor } from '../middleware/auth';
import {
  archiveOrDeleteProduct,
  createProduct,
  generateUniqueBarcode,
  getInventorySummary,
  getProductById,
  listPriceHistory,
  listProducts,
  updateProduct,
  type StockStatus,
} from '../services/products.service';
import { listStockMovements } from '../services/stock.service';
import {
  productCreateSchema,
  productUpdateSchema,
} from '../validation/schemas';

export function createProductsRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const includeInactive = req.query.includeInactive === 'true';
      const statusParam = req.query.status;
      const status =
        statusParam === 'active' || statusParam === 'inactive' || statusParam === 'all'
          ? statusParam
          : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const category = typeof req.query.category === 'string' ? req.query.category : undefined;
      const stockStatusParam = req.query.stockStatus;
      const stockStatus: 'all' | StockStatus | undefined =
        stockStatusParam === 'all' ||
        stockStatusParam === 'ok' ||
        stockStatusParam === 'low' ||
        stockStatusParam === 'out'
          ? stockStatusParam
          : undefined;
      const isKitParam = req.query.isKit;
      const isKit =
        isKitParam === 'true' ? true : isKitParam === 'false' ? false : undefined;

      const rows = await listProducts(ctx, {
        includeInactive,
        status,
        search,
        category,
        stockStatus,
        isKit,
      });
      res.json({ products: rows });
    } catch (err) {
      next(err);
    }
  });

  router.get('/summary', async (_req, res, next) => {
    try {
      const summary = await getInventorySummary(ctx);
      res.json({ summary });
    } catch (err) {
      next(err);
    }
  });

  router.post('/generate-barcode', async (req, res, next) => {
    try {
      await resolveEffectiveActor(ctx, req, 'canManageProducts');
      const generated = await generateUniqueBarcode(ctx);
      res.json(generated);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const product = await getProductById(ctx, req.params.id);
      res.json({ product });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/movements', async (req, res, next) => {
    try {
      const movements = await listStockMovements(ctx, { productId: req.params.id });
      res.json({ movements });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/price-history', async (req, res, next) => {
    try {
      const history = await listPriceHistory(ctx, req.params.id);
      res.json({ history });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      await resolveEffectiveActor(ctx, req, 'canManageProducts');
      const parsed = productCreateSchema.parse(req.body);
      const product = await createProduct(ctx, parsed);
      res.status(201).json({ product });
    } catch (err) {
      next(err);
    }
  });

  const handleProductUpdate = async (req: Parameters<Router['put']>[1] extends (...args: infer A) => unknown ? A[0] : never, res: Parameters<Router['put']>[1] extends (...args: infer A) => unknown ? A[1] : never, next: Parameters<Router['put']>[1] extends (...args: infer A) => unknown ? A[2] : never) => {
    try {
      const parsed = productUpdateSchema.parse(req.body);
      const keys = Object.keys(parsed);
      const onlyPriceFields = keys.every(
        (k) => k === 'salePriceCents' || k === 'costPriceCents' || k === 'priceReason'
      );
      if (onlyPriceFields) {
        const actor = await resolveEffectiveActor(ctx, req);
        if (actor && !actor.canManageProducts && !actor.canChangePrices) {
          await resolveEffectiveActor(ctx, req, 'canChangePrices');
        }
      } else {
        await resolveEffectiveActor(ctx, req, 'canManageProducts');
      }
      const product = await updateProduct(ctx, req.params.id, parsed);
      res.json({ product });
    } catch (err) {
      next(err);
    }
  };

  router.put('/:id', handleProductUpdate);
  router.patch('/:id', handleProductUpdate);

  // Soft-archive by default; if ?hard=true, blocks physical deletion if history exists
  router.delete('/:id', async (req, res, next) => {
    try {
      await resolveEffectiveActor(ctx, req, 'canManageProducts');
      const hard = req.query.hard === 'true';
      const result = await archiveOrDeleteProduct(ctx, req.params.id, { hard });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
