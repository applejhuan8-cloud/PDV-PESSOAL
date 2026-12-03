import fs from 'fs';
import path from 'path';
import express, { type Express } from 'express';
import type { DatabaseContext } from './db';
import { createBackupRouter } from './routes/backup.routes';
import { createCashRouter } from './routes/cash.routes';
import { createCategoriesRouter } from './routes/categories.routes';
import { createFinancialRouter } from './routes/financial.routes';
import { createHealthRouter } from './routes/health.routes';
import { createImportRouter } from './routes/import.routes';
import { createPayablesRouter } from './routes/payables.routes';
import { createProductsRouter } from './routes/products.routes';
import { createPurchasesRouter } from './routes/purchases.routes';
import { createReportsRouter } from './routes/reports.routes';
import { createReturnsRouter } from './routes/returns.routes';
import { createSalesRouter } from './routes/sales.routes';
import { createSettingsRouter } from './routes/settings.routes';
import { createStockRouter } from './routes/stock.routes';
import { createSuppliersRouter } from './routes/suppliers.routes';
import { AppError, errorHandler } from './utils/errors';

export interface CreateAppOptions {
  serveStatic?: boolean;
  distDir?: string;
}

export function createApp(
  ctx: DatabaseContext,
  options: CreateAppOptions = {}
): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '10mb' }));

  app.use('/api/health', createHealthRouter(ctx));
  app.use('/api/categories', createCategoriesRouter(ctx));
  app.use('/api/products', createProductsRouter(ctx));
  app.use('/api/sales', createSalesRouter(ctx));
  app.use('/api/settings', createSettingsRouter(ctx));
  app.use('/api/import', createImportRouter(ctx));
  app.use('/api/backup', createBackupRouter(ctx));
  app.use('/api/stock-movements', createStockRouter(ctx));
  app.use('/api/suppliers', createSuppliersRouter(ctx));
  app.use('/api/purchases', createPurchasesRouter(ctx));
  app.use('/api/payables', createPayablesRouter(ctx));
  app.use('/api/purchase-returns', createReturnsRouter(ctx));
  app.use('/api/cash-sessions', createCashRouter(ctx));
  app.use('/api/financial', createFinancialRouter(ctx));
  app.use('/api/reports', createReportsRouter(ctx));

  app.use('/api', (_req, _res, next) => {
    next(new AppError(404, 'ENDPOINT_NOT_FOUND', 'Rota da API não encontrada.'));
  });

  if (options.serveStatic) {
    const distDir = options.distDir ?? path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.use(errorHandler);

  return app;
}
