import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { resolveEffectiveActor } from '../middleware/auth';
import {
  createManualAnnouncement,
  dismissNotification,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  syncNotifications,
} from '../services/notifications.service';
import { manualAnnouncementSchema } from '../validation/schemas';

export function createNotificationsRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const includeDismissed = req.query.includeDismissed === 'true';
      const shouldSync = req.query.sync === 'true';
      const scopeFilter = req.authOperator
        ? { operatorId: req.authOperator.id, role: req.authOperator.role }
        : undefined;
      const result = shouldSync
        ? await syncNotifications(ctx, scopeFilter)
        : await listNotifications(ctx, { includeDismissed, ...scopeFilter });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/sync', async (req, res, next) => {
    try {
      const scopeFilter = req.authOperator
        ? { operatorId: req.authOperator.id, role: req.authOperator.role }
        : undefined;
      const result = await syncNotifications(ctx, scopeFilter);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/announcements', async (req, res, next) => {
    try {
      const parsed = manualAnnouncementSchema.parse(req.body);
      const actor = await resolveEffectiveActor(ctx, req, 'canSendAnnouncements');
      const notification = await createManualAnnouncement(ctx, parsed, actor);
      res.status(201).json({ notification });
    } catch (err) {
      next(err);
    }
  });

  router.post('/read-all', async (_req, res, next) => {
    try {
      await markAllNotificationsRead(ctx);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/read', async (req, res, next) => {
    try {
      const isRead =
        typeof req.body?.isRead === 'boolean' ? req.body.isRead : true;
      const notification = await markNotificationRead(ctx, req.params.id, isRead);
      res.json({ notification });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/dismiss', async (req, res, next) => {
    try {
      await dismissNotification(ctx, req.params.id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
