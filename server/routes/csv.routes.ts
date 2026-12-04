import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { resolveEffectiveActor } from '../middleware/auth';
import {
  commitCsvImport,
  exportCsv,
  previewCsvImport,
  type CsvEntity,
} from '../services/csv.service';
import { AppError } from '../utils/errors';
import { csvImportSchema, csvPreviewSchema } from '../validation/schemas';

function parseCsvEntity(raw: string): CsvEntity {
  if (
    raw === 'products' ||
    raw === 'inventory' ||
    raw === 'customers' ||
    raw === 'suppliers'
  ) {
    return raw;
  }
  throw new AppError(
    400,
    'INVALID_CSV_ENTITY',
    'Entidade CSV inválida. Utilize products, inventory, customers ou suppliers.'
  );
}

export function createCsvRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/export/:entity', async (req, res, next) => {
    try {
      const entity = parseCsvEntity(req.params.entity);
      const inventoryCountId =
        typeof req.query.inventoryCountId === 'string'
          ? req.query.inventoryCountId
          : undefined;
      const result = await exportCsv(ctx, entity, { inventoryCountId });
      if (req.query.download === 'true') {
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${result.filename}"`
        );
        res.send(result.csv);
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/preview', async (req, res, next) => {
    try {
      await resolveEffectiveActor(ctx, req, 'canManageProducts');
      const parsed = csvPreviewSchema.parse(req.body);
      const preview = await previewCsvImport(ctx, parsed);
      res.json({ preview });
    } catch (err) {
      next(err);
    }
  });

  router.post('/import', async (req, res, next) => {
    try {
      await resolveEffectiveActor(ctx, req, 'canManageProducts');
      const parsed = csvImportSchema.parse(req.body);
      const result = await commitCsvImport(ctx, parsed);
      res.json({ result });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
