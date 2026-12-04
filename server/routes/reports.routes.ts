import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { requirePermission } from '../middleware/auth';
import { getDreReport, getManagementReports } from '../services/reports.service';

export function createReportsRouter(ctx: DatabaseContext): Router {
  const router = Router();
  router.use(requirePermission(ctx, 'canViewFinancialReports'));

  router.get('/management', async (req, res, next) => {
    try {
      const preset = typeof req.query.preset === 'string' ? req.query.preset : undefined;
      const startDate =
        typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
      const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
      const referenceDate =
        typeof req.query.referenceDate === 'string' ? req.query.referenceDate : undefined;
      const reports = await getManagementReports(ctx, {
        preset,
        startDate,
        endDate,
        referenceDate,
      });
      res.json({ reports });
    } catch (err) {
      next(err);
    }
  });

  router.get('/dre', async (req, res, next) => {
    try {
      const preset = typeof req.query.preset === 'string' ? req.query.preset : undefined;
      const startDate =
        typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
      const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
      const referenceDate =
        typeof req.query.referenceDate === 'string' ? req.query.referenceDate : undefined;
      const dre = await getDreReport(ctx, {
        preset,
        startDate,
        endDate,
        referenceDate,
      });
      res.json({ dre });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
