import { Router } from 'express';
import type { DatabaseContext } from '../db';
import {
  archiveOrDeleteProduct,
  createProduct,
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

      const rows = await listProducts(ctx, {
        includeInactive,
        status,
        search,
        category,
        stockStatus,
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
      const parsed = productCreateSchema.parse(req.body);
      const product = await createProduct(ctx, parsed);
      res.status(201).json({ product });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const parsed = productUpdateSchema.parse(req.body);
      const product = await updateProduct(ctx, req.params.id, parsed);
      res.json({ product });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const parsed = productUpdateSchema.parse(req.body);
      const product = await updateProduct(ctx, req.params.id, parsed);
      res.json({ product });
    } catch (err) {
      next(err);
    }
  });

  // Soft-archive by default; if ?hard=true, blocks physical deletion if history exists
  router.delete('/:id', async (req, res, next) => {
    try {
      const hard = req.query.hard === 'true';
      const result = await archiveOrDeleteProduct(ctx, req.params.id, { hard });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
