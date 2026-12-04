import type { NextFunction, Request, Response } from 'express';
import type { DatabaseContext } from '../db';
import { getAuthStatus, resolveSessionByToken } from '../services/auth.service';
import {
  PERMISSION_LABELS,
  recordAuditLog,
  resolveOperatorWithPermission,
  type OperatorDTO,
  type OperatorPermission,
} from '../services/operators.service';
import { AppError } from '../utils/errors';

export const SESSION_COOKIE_NAME = 'pdv_session';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      authOperator?: OperatorDTO | null;
      authToken?: string | null;
      authSource?: 'bearer' | 'cookie' | null;
      authActiveMode?: boolean;
    }
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function extractAuthToken(req: Request): {
  token: string | null;
  source: 'bearer' | 'cookie' | null;
} {
  const authHeader = req.header('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer.length > 0) {
      return { token: bearer, source: 'bearer' };
    }
  }
  const cookies = parseCookies(req.header('cookie'));
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken && cookieToken.trim().length > 0) {
    return { token: cookieToken.trim(), source: 'cookie' };
  }
  return { token: null, source: null };
}

const PUBLIC_API_PATHS = new Set([
  '/health',
  '/auth/status',
  '/auth/bootstrap',
  '/auth/login',
]);

export function createAuthMiddleware(ctx: DatabaseContext) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const { token, source } = extractAuthToken(req);
      const status = await getAuthStatus(ctx);
      req.authActiveMode = status.hasPasswordUsers;
      req.authToken = token;
      req.authSource = source;

      if (token) {
        const operator = await resolveSessionByToken(ctx, token);
        if (!operator) {
          throw new AppError(
            401,
            'UNAUTHENTICATED',
            'Sessão inválida ou expirada. Faça login novamente.'
          );
        }

        // CSRF guard for cookie-authenticated mutations
        if (
          source === 'cookie' &&
          !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())
        ) {
          const xRequestedWith = req.header('x-requested-with');
          const contentType = req.header('content-type') ?? '';
          if (
            xRequestedWith !== 'XMLHttpRequest' &&
            !contentType.includes('application/json')
          ) {
            throw new AppError(403, 'CSRF_REQUIRED', 'Cabeçalho de segurança ausente na requisição.');
          }
        }

        req.authOperator = operator;
        next();
        return;
      }

      // No token supplied
      if (PUBLIC_API_PATHS.has(req.path)) {
        req.authOperator = null;
        next();
        return;
      }

      if (status.hasPasswordUsers) {
        throw new AppError(
          401,
          'UNAUTHENTICATED',
          'Autenticação obrigatória. Faça login para acessar este recurso.'
        );
      }

      // Unbootstrapped legacy compatibility mode (Stages 01-05 tests before bootstrap)
      req.authOperator = null;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function getEffectiveOperatorId(
  req: Request,
  fallbackBodyOperatorId?: string | null
): string | null {
  if (req.authOperator) {
    return req.authOperator.id;
  }
  return fallbackBodyOperatorId ?? req.header('x-operator-id') ?? null;
}

export async function resolveEffectiveActor(
  ctx: DatabaseContext,
  req: Request,
  requiredPermission?: OperatorPermission,
  fallbackBodyOperatorId?: string | null
): Promise<OperatorDTO | null> {
  if (req.authOperator) {
    if (requiredPermission && !req.authOperator[requiredPermission]) {
      await recordAuditLog(ctx.db, {
        module: 'rbac',
        action: 'permission_denied',
        entityType: 'permission',
        entityId: requiredPermission,
        operatorId: req.authOperator.id,
        operatorName: req.authOperator.name,
        summary: `Acesso negado a "${req.authOperator.name}" para ${PERMISSION_LABELS[requiredPermission]}`,
        outcome: 'denied',
      });
      throw new AppError(
        403,
        'PERMISSION_DENIED',
        `Operador "${req.authOperator.name}" não tem permissão para ${PERMISSION_LABELS[requiredPermission]}.`
      );
    }
    return req.authOperator;
  }

  // Unbootstrapped mode: check header/body operatorId if passed
  const opId = fallbackBodyOperatorId ?? req.header('x-operator-id') ?? null;
  if (!opId) {
    return null;
  }
  return resolveOperatorWithPermission(ctx.db, opId, requiredPermission);
}

export function requirePermission(ctx: DatabaseContext, permission: OperatorPermission) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      await resolveEffectiveActor(ctx, req, permission);
      next();
    } catch (err) {
      next(err);
    }
  };
}
