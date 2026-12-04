import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { resolveEffectiveActor } from '../middleware/auth';
import {
  exportDatabaseBackup,
  restoreDatabaseBackup,
  verifyBackupReferentialIntegrity,
} from '../services/backup.service';
import { backupFileSchema, restoreRequestSchema } from '../validation/schemas';

export function createBackupRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/export', async (req, res, next) => {
    try {
      await resolveEffectiveActor(ctx, req, 'canManageSettings');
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

  router.post('/validate', async (req, res, next) => {
    try {
      await resolveEffectiveActor(ctx, req, 'canManageSettings');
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
          operators: (parsed.data.operators ?? []).length,
          customers: (parsed.data.customers ?? []).length,
          customerReceivables: (parsed.data.customerReceivables ?? []).length,
          customerReceivableReversals: (parsed.data.customerReceivableReversals ?? []).length,
          receivableRenegotiations: (parsed.data.receivableRenegotiations ?? []).length,
          customerInteractions: (parsed.data.customerInteractions ?? []).length,
          customerCreditLimitLogs: (parsed.data.customerCreditLimitLogs ?? []).length,
          promotions: (parsed.data.promotions ?? []).length,
          saleReturns: (parsed.data.saleReturns ?? []).length,
          saleCancellations: (parsed.data.saleCancellations ?? []).length,
          inventoryCounts: (parsed.data.inventoryCounts ?? []).length,
          productBatches: (parsed.data.productBatches ?? []).length,
          batchMovements: (parsed.data.batchMovements ?? []).length,
          salesGoals: (parsed.data.salesGoals ?? []).length,
          commissionRules: (parsed.data.commissionRules ?? []).length,
          salesCommissions: (parsed.data.salesCommissions ?? []).length,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/restore', async (req, res, next) => {
    try {
      await resolveEffectiveActor(ctx, req, 'canManageSettings');
      const parsed = restoreRequestSchema.parse(req.body);
      const result = await restoreDatabaseBackup(ctx, parsed.backup);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
