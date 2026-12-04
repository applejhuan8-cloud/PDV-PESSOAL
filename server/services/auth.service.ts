import crypto from 'crypto';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import { authSessions, operators } from '../db/schema';
import { AppError } from '../utils/errors';
import { makeId } from './categories.service';
import {
  getRolePermissionDefaults,
  mapOperator,
  recordAuditLog,
  type OperatorDTO,
} from './operators.service';

const SESSION_TTL_HOURS = 12;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt$')) {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 3) {
    return false;
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) {
    return false;
  }
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) {
      return false;
    }
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export interface AuthStatusDTO {
  needsBootstrap: boolean;
  hasPasswordUsers: boolean;
  sessionTtlHours: number;
}

export async function getAuthStatus(ctx: DatabaseContext): Promise<AuthStatusDTO> {
  const rows = await ctx.db
    .select({
      id: operators.id,
      role: operators.role,
      active: operators.active,
      passwordHash: operators.passwordHash,
    })
    .from(operators);

  const hasPasswordUsers = rows.some((r) => Boolean(r.passwordHash && r.passwordHash.length > 0));
  const hasAdminWithPassword = rows.some(
    (r) => r.role === 'admin' && r.active && Boolean(r.passwordHash && r.passwordHash.length > 0)
  );

  return {
    needsBootstrap: !hasAdminWithPassword,
    hasPasswordUsers,
    sessionTtlHours: SESSION_TTL_HOURS,
  };
}

async function createSessionInTx(
  tx: DatabaseContext['db'],
  operatorId: string,
  userAgent?: string | null
): Promise<{ token: string; expiresAt: Date }> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);

  await tx.insert(authSessions).values({
    id: makeId('sess'),
    operatorId,
    tokenHash,
    expiresAt,
    revokedAt: null,
    userAgent: userAgent ? userAgent.slice(0, 240) : null,
    createdAt: new Date(),
  });

  return { token: rawToken, expiresAt };
}

export async function bootstrapAdmin(
  ctx: DatabaseContext,
  input: {
    name: string;
    login: string;
    password: string;
  },
  userAgent?: string | null
): Promise<{ token: string; expiresAt: string; operator: OperatorDTO }> {
  const status = await getAuthStatus(ctx);
  if (!status.needsBootstrap) {
    throw new AppError(
      409,
      'BOOTSTRAP_ALREADY_COMPLETED',
      'O administrador inicial já foi configurado. Faça login para continuar.'
    );
  }

  const normalizedLogin = input.login.trim().toLowerCase();
  const passwordHash = hashPassword(input.password);
  const now = new Date();
  const adminDefaults = getRolePermissionDefaults('admin');

  return ctx.db.transaction(async (tx) => {
    const existingWithLogin = await tx
      .select({ id: operators.id })
      .from(operators)
      .where(sql`LOWER(${operators.login}) = ${normalizedLogin} AND ${operators.id} <> 'op_admin'`)
      .limit(1);

    if (existingWithLogin.length > 0) {
      throw new AppError(409, 'LOGIN_ALREADY_EXISTS', 'Este login já está em uso.');
    }

    const opAdminRows = await tx
      .select()
      .from(operators)
      .where(eq(operators.id, 'op_admin'))
      .limit(1);

    let savedRow: typeof operators.$inferSelect;
    if (opAdminRows.length > 0) {
      const [updated] = await tx
        .update(operators)
        .set({
          name: input.name.trim(),
          login: normalizedLogin,
          passwordHash,
          role: 'admin',
          failedLoginAttempts: 0,
          lockedUntil: null,
          lastLoginAt: now,
          active: true,
          canCancelSale: true,
          canRefundSale: true,
          canOverrideDiscount: true,
          maxDiscountPercent: '100.00',
          canApproveInventory: true,
          canManagePromotions: true,
          canManageSettings: true,
          canOpenCloseCash: true,
          canSell: true,
          canChangePrices: true,
          canViewCostsMargins: true,
          canManageProducts: true,
          canAdjustStock: true,
          canManageCustomers: true,
          canAuthorizeCredit: true,
          canReceivePayments: true,
          canReversePayments: true,
          canViewFinancialReports: true,
          canManageUsers: true,
          canViewAuditLogs: true,
          canSellExpiredBatch: true,
          canManageGoals: true,
          canApproveCommissions: true,
          canSendAnnouncements: true,
          updatedAt: now,
        })
        .where(eq(operators.id, 'op_admin'))
        .returning();
      savedRow = updated;
    } else {
      const [inserted] = await tx
        .insert(operators)
        .values({
          id: 'op_admin',
          name: input.name.trim(),
          login: normalizedLogin,
          passwordHash,
          role: 'admin',
          failedLoginAttempts: 0,
          lastLoginAt: now,
          active: true,
          ...adminDefaults,
          maxDiscountPercent: '100.00',
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      savedRow = inserted;
    }

    const session = await createSessionInTx(tx, savedRow.id, userAgent);
    const dto = mapOperator(savedRow);

    await recordAuditLog(tx, {
      module: 'auth',
      action: 'auth_bootstrap',
      entityType: 'operator',
      entityId: dto.id,
      operatorId: dto.id,
      operatorName: dto.name,
      summary: `Administrador inicial "${dto.name}" (${dto.login}) configurado no sistema`,
      newValues: { id: dto.id, name: dto.name, login: dto.login, role: dto.role },
    });

    return {
      token: session.token,
      expiresAt: session.expiresAt.toISOString(),
      operator: dto,
    };
  });
}

export async function loginWithPassword(
  ctx: DatabaseContext,
  input: { login: string; password: string },
  userAgent?: string | null
): Promise<{ token: string; expiresAt: string; operator: OperatorDTO }> {
  const normalizedLogin = input.login.trim().toLowerCase();
  const rows = await ctx.db
    .select()
    .from(operators)
    .where(sql`LOWER(${operators.login}) = ${normalizedLogin}`)
    .limit(1);

  if (rows.length === 0) {
    await recordAuditLog(ctx.db, {
      module: 'auth',
      action: 'auth_login_failed',
      entityType: 'auth',
      entityId: normalizedLogin || 'unknown',
      operatorName: normalizedLogin || 'Desconhecido',
      summary: `Tentativa de login com usuário inexistente (${normalizedLogin})`,
      outcome: 'denied',
    });
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Login ou senha inválidos.');
  }

  const user = rows[0];
  if (!user.active) {
    await recordAuditLog(ctx.db, {
      module: 'auth',
      action: 'auth_login_denied_inactive',
      entityType: 'operator',
      entityId: user.id,
      operatorId: user.id,
      operatorName: user.name,
      summary: `Tentativa de login de usuário inativo "${user.name}"`,
      outcome: 'denied',
    });
    throw new AppError(403, 'OPERATOR_INACTIVE', 'Usuário inativo. Contate o administrador.');
  }

  const now = new Date();
  if (user.lockedUntil && user.lockedUntil.getTime() > now.getTime()) {
    const minutesLeft = Math.max(
      1,
      Math.ceil((user.lockedUntil.getTime() - now.getTime()) / (60 * 1000))
    );
    await recordAuditLog(ctx.db, {
      module: 'auth',
      action: 'auth_login_locked',
      entityType: 'operator',
      entityId: user.id,
      operatorId: user.id,
      operatorName: user.name,
      summary: `Tentativa de login durante bloqueio temporário (${user.login})`,
      outcome: 'denied',
    });
    throw new AppError(
      429,
      'ACCOUNT_LOCKED',
      `Conta bloqueada temporariamente por tentativas inválidas. Aguarde ${minutesLeft} minuto(s).`
    );
  }

  const valid = verifyPassword(input.password, user.passwordHash);
  if (!valid) {
    const nextAttempts = (user.failedLoginAttempts ?? 0) + 1;
    const shouldLock = nextAttempts >= MAX_FAILED_ATTEMPTS;
    const lockedUntil = shouldLock
      ? new Date(now.getTime() + LOCKOUT_MINUTES * 60 * 1000)
      : null;

    await ctx.db
      .update(operators)
      .set({
        failedLoginAttempts: nextAttempts,
        lockedUntil,
        updatedAt: now,
      })
      .where(eq(operators.id, user.id));

    await recordAuditLog(ctx.db, {
      module: 'auth',
      action: shouldLock ? 'auth_account_locked' : 'auth_login_failed',
      entityType: 'operator',
      entityId: user.id,
      operatorId: user.id,
      operatorName: user.name,
      summary: shouldLock
        ? `Conta "${user.name}" bloqueada após ${nextAttempts} tentativas inválidas`
        : `Senha incorreta para "${user.name}" (tentativa ${nextAttempts}/${MAX_FAILED_ATTEMPTS})`,
      outcome: 'denied',
    });

    if (shouldLock) {
      throw new AppError(
        429,
        'ACCOUNT_LOCKED',
        `Conta bloqueada por ${LOCKOUT_MINUTES} minutos após ${MAX_FAILED_ATTEMPTS} tentativas inválidas.`
      );
    }

    throw new AppError(401, 'INVALID_CREDENTIALS', 'Login ou senha inválidos.');
  }

  return ctx.db.transaction(async (tx) => {
    const [updatedUser] = await tx
      .update(operators)
      .set({
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: now,
        updatedAt: now,
      })
      .where(eq(operators.id, user.id))
      .returning();

    const session = await createSessionInTx(tx, updatedUser.id, userAgent);
    const dto = mapOperator(updatedUser);

    await recordAuditLog(tx, {
      module: 'auth',
      action: 'auth_login_success',
      entityType: 'operator',
      entityId: dto.id,
      operatorId: dto.id,
      operatorName: dto.name,
      summary: `Login realizado por "${dto.name}" (${dto.login})`,
    });

    return {
      token: session.token,
      expiresAt: session.expiresAt.toISOString(),
      operator: dto,
    };
  });
}

export async function resolveSessionByToken(
  ctx: DatabaseContext,
  rawToken: string
): Promise<OperatorDTO | null> {
  if (!rawToken || rawToken.trim().length < 16) {
    return null;
  }
  const tokenHash = hashSessionToken(rawToken.trim());
  const now = new Date();

  const rows = await ctx.db
    .select({
      session: authSessions,
      operator: operators,
    })
    .from(authSessions)
    .innerJoin(operators, eq(authSessions.operatorId, operators.id))
    .where(
      and(
        eq(authSessions.tokenHash, tokenHash),
        isNull(authSessions.revokedAt),
        gt(authSessions.expiresAt, now)
      )
    )
    .limit(1);

  if (rows.length === 0) {
    return null;
  }

  const op = rows[0].operator;
  if (!op.active) {
    return null;
  }

  return mapOperator(op);
}

export async function logoutSession(
  ctx: DatabaseContext,
  rawToken: string | null,
  actor?: OperatorDTO | null
): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken.trim());
  const now = new Date();
  await ctx.db
    .update(authSessions)
    .set({ revokedAt: now })
    .where(eq(authSessions.tokenHash, tokenHash));

  if (actor) {
    await recordAuditLog(ctx.db, {
      module: 'auth',
      action: 'auth_logout',
      entityType: 'operator',
      entityId: actor.id,
      operatorId: actor.id,
      operatorName: actor.name,
      summary: `Logout realizado por "${actor.name}"`,
    });
  }
}

export async function changeOwnPassword(
  ctx: DatabaseContext,
  operatorId: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const rows = await ctx.db
    .select()
    .from(operators)
    .where(eq(operators.id, operatorId))
    .limit(1);

  if (rows.length === 0) {
    throw new AppError(404, 'OPERATOR_NOT_FOUND', 'Usuário não encontrado.');
  }
  const user = rows[0];
  if (user.passwordHash && !verifyPassword(currentPassword, user.passwordHash)) {
    throw new AppError(401, 'INVALID_CURRENT_PASSWORD', 'Senha atual incorreta.');
  }

  const nextHash = hashPassword(newPassword);
  await ctx.db.transaction(async (tx) => {
    await tx
      .update(operators)
      .set({
        passwordHash: nextHash,
        failedLoginAttempts: 0,
        lockedUntil: null,
        updatedAt: new Date(),
      })
      .where(eq(operators.id, operatorId));

    await recordAuditLog(tx, {
      module: 'auth',
      action: 'auth_password_changed',
      entityType: 'operator',
      entityId: user.id,
      operatorId: user.id,
      operatorName: user.name,
      summary: `Usuário "${user.name}" alterou a própria senha`,
    });
  });
}

export async function adminResetPassword(
  ctx: DatabaseContext,
  targetOperatorId: string,
  newPassword: string,
  actor: OperatorDTO | null,
  reason?: string | null
): Promise<void> {
  const rows = await ctx.db
    .select()
    .from(operators)
    .where(eq(operators.id, targetOperatorId))
    .limit(1);

  if (rows.length === 0) {
    throw new AppError(404, 'OPERATOR_NOT_FOUND', 'Operador alvo não encontrado.');
  }
  const target = rows[0];
  const nextHash = hashPassword(newPassword);
  const now = new Date();

  await ctx.db.transaction(async (tx) => {
    await tx
      .update(operators)
      .set({
        passwordHash: nextHash,
        failedLoginAttempts: 0,
        lockedUntil: null,
        updatedAt: now,
      })
      .where(eq(operators.id, targetOperatorId));

    // Revoke active sessions of target operator
    await tx
      .update(authSessions)
      .set({ revokedAt: now })
      .where(and(eq(authSessions.operatorId, targetOperatorId), isNull(authSessions.revokedAt)));

    await recordAuditLog(tx, {
      module: 'auth',
      action: 'auth_password_reset',
      entityType: 'operator',
      entityId: target.id,
      operatorId: actor?.id ?? null,
      operatorName: actor?.name ?? 'Administrador',
      summary: `Senha redefinida para "${target.name}" e sessões anteriores revogadas`,
      reason: reason ?? null,
    });
  });
}
