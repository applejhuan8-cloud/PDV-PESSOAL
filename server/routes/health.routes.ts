import { Router } from 'express';
import type { DatabaseContext } from '../db';

export function createHealthRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      await ctx.client.query('SELECT 1 AS ok;');
      const migrations = await ctx.client.query<{ version: string; name: string }>(
        'SELECT version, name FROM schema_migrations ORDER BY version ASC;'
      );
      res.json({
        status: 'ok',
        engine: 'pglite',
        migrations: migrations.rows,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
