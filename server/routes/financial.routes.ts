import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { requirePermission } from '../middleware/auth';
import {
  createFinancialEntry,
  getCashFlowReport,
  listFinancialEntries,
  listIntegratedExpenses,
  listIntegratedRevenues,
  updateFinancialEntry,
} from '../services/financial.service';
import {
  financialEntryCreateSchema,
  financialEntryUpdateSchema,
} from '../validation/schemas';

export function createFinancialRouter(ctx: DatabaseContext): Router {
  const router = Router();
  router.use(requirePermission(ctx, 'canViewFinancialReports'));

  router.get('/entries', async (req, res, next) => {
    try {
      const entryType =
        req.query.entryType === 'revenue' || req.query.entryType === 'expense'
          ? req.query.entryType
          : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const category =
        typeof req.query.category === 'string' ? req.query.category : undefined;
      const preset = typeof req.query.preset === 'string' ? req.query.preset : undefined;
      const startDate =
        typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
      const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;

      const entries = await listFinancialEntries(ctx, {
        entryType,
        status,
        category,
        preset,
        startDate,
        endDate,
      });
      res.json({ entries });
    } catch (err) {
      next(err);
    }
  });

  router.post('/entries', async (req, res, next) => {
    try {
      const parsed = financialEntryCreateSchema.parse(req.body);
      const result = await createFinancialEntry(ctx, parsed);
      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.put('/entries/:id', async (req, res, next) => {
    try {
      const parsed = financialEntryUpdateSchema.parse(req.body);
      const entry = await updateFinancialEntry(ctx, req.params.id, parsed);
      res.json({ entry });
    } catch (err) {
      next(err);
    }
  });

  router.get('/revenues', async (req, res, next) => {
    try {
      const preset = typeof req.query.preset === 'string' ? req.query.preset : undefined;
      const startDate =
        typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
      const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const data = await listIntegratedRevenues(ctx, {
        preset,
        startDate,
        endDate,
        search,
      });
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.get('/expenses', async (req, res, next) => {
    try {
      const preset = typeof req.query.preset === 'string' ? req.query.preset : undefined;
      const startDate =
        typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
      const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
      const category =
        typeof req.query.category === 'string' ? req.query.category : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const data = await listIntegratedExpenses(ctx, {
        preset,
        startDate,
        endDate,
        category,
        status,
        search,
      });
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.get('/cash-flow', async (req, res, next) => {
    try {
      const preset = typeof req.query.preset === 'string' ? req.query.preset : undefined;
      const startDate =
        typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
      const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
      const referenceDate =
        typeof req.query.referenceDate === 'string' ? req.query.referenceDate : undefined;
      const cashFlow = await getCashFlowReport(ctx, {
        preset,
        startDate,
        endDate,
        referenceDate,
      });
      res.json({ cashFlow });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
