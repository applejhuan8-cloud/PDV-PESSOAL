import { Router } from 'express';
import type { DatabaseContext } from '../db';
import {
  exportDatabaseBackup,
  restoreDatabaseBackup,
  verifyBackupReferentialIntegrity,
} from '../services/backup.service';
import { backupFileSchema, restoreRequestSchema } from '../validation/schemas';

export function createBackupRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/export', async (_req, res, next) => {
    try {
      const backup = await exportDatabaseBackup(ctx);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="pdv-pessoal-backup-${backup.exportedAt.slice(0, 10)}.json"`
      );
      res.json(backup);
    } catch (err) {
      next(err);
    }
  });

  router.post('/validate', (req, res, next) => {
    try {
      const parsed = backupFileSchema.parse(req.body);
      verifyBackupReferentialIntegrity(parsed);
      res.json({
        valid: true,
        format: parsed.format,
        version: parsed.version,
        exportedAt: parsed.exportedAt,
        counts: {
          categories: parsed.data.categories.length,
          products: parsed.data.products.length,
          sales: parsed.data.sales.length,
          saleItems: parsed.data.saleItems.length,
          payments: parsed.data.payments.length,
          stockMovements: parsed.data.stockMovements.length,
          productPriceHistory: (parsed.data.productPriceHistory ?? []).length,
          appSettings: parsed.data.appSettings.length,
          suppliers: (parsed.data.suppliers ?? []).length,
          purchases: (parsed.data.purchases ?? []).length,
          purchaseItems: (parsed.data.purchaseItems ?? []).length,
          accountsPayable: (parsed.data.accountsPayable ?? []).length,
          payablePayments: (parsed.data.payablePayments ?? []).length,
          purchaseReturns: (parsed.data.purchaseReturns ?? []).length,
          purchaseReturnItems: (parsed.data.purchaseReturnItems ?? []).length,
          cashSessions: (parsed.data.cashSessions ?? []).length,
          cashMovements: (parsed.data.cashMovements ?? []).length,
          financialEntries: (parsed.data.financialEntries ?? []).length,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/restore', async (req, res, next) => {
    try {
      const parsed = restoreRequestSchema.parse(req.body);
      const result = await restoreDatabaseBackup(ctx, parsed.backup);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
