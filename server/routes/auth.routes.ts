import { Router, type Response } from 'express';
import type { DatabaseContext } from '../db';
import { SESSION_COOKIE_NAME } from '../middleware/auth';
import {
  bootstrapAdmin,
  changeOwnPassword,
  getAuthStatus,
  loginWithPassword,
  logoutSession,
} from '../services/auth.service';
import { AppError } from '../utils/errors';
import {
  authBootstrapSchema,
  authChangePasswordSchema,
  authLoginSchema,
} from '../validation/schemas';

function setSessionCookie(res: Response, token: string, expiresAtIso: string): void {
  const expires = new Date(expiresAtIso);
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.ALLOW_INSECURE_COOKIE !== 'true',
    path: '/',
    expires,
  });
}

export function createAuthRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/status', async (_req, res, next) => {
    try {
      const status = await getAuthStatus(ctx);
      res.json(status);
    } catch (err) {
      next(err);
    }
  });

  router.post('/bootstrap', async (req, res, next) => {
    try {
      const parsed = authBootstrapSchema.parse(req.body);
      const result = await bootstrapAdmin(ctx, parsed, req.header('user-agent'));
      setSessionCookie(res, result.token, result.expiresAt);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const parsed = authLoginSchema.parse(req.body);
      const result = await loginWithPassword(ctx, parsed, req.header('user-agent'));
      setSessionCookie(res, result.token, result.expiresAt);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', async (req, res, next) => {
    try {
      await logoutSession(ctx, req.authToken ?? null, req.authOperator ?? null);
      res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', async (req, res, next) => {
    try {
      const status = await getAuthStatus(ctx);
      res.json({
        authenticated: Boolean(req.authOperator),
        operator: req.authOperator ?? null,
        needsBootstrap: status.needsBootstrap,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/change-password', async (req, res, next) => {
    try {
      if (!req.authOperator) {
        throw new AppError(401, 'UNAUTHENTICATED', 'Faça login para alterar sua senha.');
      }
      const parsed = authChangePasswordSchema.parse(req.body);
      await changeOwnPassword(
        ctx,
        req.authOperator.id,
        parsed.currentPassword,
        parsed.newPassword
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
