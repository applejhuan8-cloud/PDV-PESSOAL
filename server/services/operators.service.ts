import { and, desc, eq, gte, lte, or, sql } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import { auditLogs, authSessions, operators } from '../db/schema';
import { AppError } from '../utils/errors';
import { makeId } from './categories.service';

export type OperatorPermission =
  | 'canCancelSale'
  | 'canRefundSale'
  | 'canOverrideDiscount'
  | 'canApproveInventory'
  | 'canManagePromotions'
  | 'canManageSettings'
  | 'canOpenCloseCash'
  | 'canSell'
  | 'canChangePrices'
  | 'canViewCostsMargins'
  | 'canManageProducts'
  | 'canAdjustStock'
  | 'canManageCustomers'
  | 'canAuthorizeCredit'
  | 'canReceivePayments'
  | 'canReversePayments'
  | 'canViewFinancialReports'
  | 'canManageUsers'
  | 'canViewAuditLogs'
  | 'canSellExpiredBatch'
  | 'canManageGoals'
  | 'canApproveCommissions'
  | 'canSendAnnouncements';

export interface OperatorDTO {
  id: string;
  name: string;
  login: string | null;
  hasPassword: boolean;
  role: string;
  hasPin: boolean;
  defaultCommissionPercent: number;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  canCancelSale: boolean;
  canRefundSale: boolean;
  canOverrideDiscount: boolean;
  maxDiscountPercent: number;
  canApproveInventory: boolean;
  canManagePromotions: boolean;
  canManageSettings: boolean;
  canOpenCloseCash: boolean;
  canSell: boolean;
  canChangePrices: boolean;
  canViewCostsMargins: boolean;
  canManageProducts: boolean;
  canAdjustStock: boolean;
  canManageCustomers: boolean;
  canAuthorizeCredit: boolean;
  canReceivePayments: boolean;
  canReversePayments: boolean;
  canViewFinancialReports: boolean;
  canManageUsers: boolean;
  canViewAuditLogs: boolean;
  canSellExpiredBatch: boolean;
  canManageGoals: boolean;
  canApproveCommissions: boolean;
  canSendAnnouncements: boolean;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogDTO {
  id: string;
  module: string;
  action: string;
  entityType: string;
  entityId: string;
  operatorId: string | null;
  operatorName: string;
  summary: string;
  details: Record<string, unknown>;
  previousValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
  reason: string | null;
  outcome: string;
  technicalContext: Record<string, unknown> | null;
  createdAt: string;
}

export const PERMISSION_LABELS: Record<OperatorPermission, string> = {
  canCancelSale: 'cancelar vendas',
  canRefundSale: 'registrar devoluções ou estornos',
  canOverrideDiscount: 'conceder descontos acima do limite',
  canApproveInventory: 'aprovar inventário físico e ajustar estoque',
  canManagePromotions: 'gerenciar promoções',
  canManageSettings: 'alterar configurações comerciais',
  canOpenCloseCash: 'abrir ou fechar sessões de caixa',
  canSell: 'operar frente de caixa e realizar vendas',
  canChangePrices: 'alterar preços de produtos',
  canViewCostsMargins: 'visualizar custos e margens de lucro',
  canManageProducts: 'cadastrar e editar produtos',
  canAdjustStock: 'realizar movimentações e ajustes de estoque',
  canManageCustomers: 'cadastrar e editar clientes',
  canAuthorizeCredit: 'autorizar vendas acima do limite de crédito e alterar limites',
  canReceivePayments: 'receber parcelas do crediário',
  canReversePayments: 'estornar recebimentos e renegociar títulos do crediário',
  canViewFinancialReports: 'acessar relatórios gerenciais, financeiro e DRE',
  canManageUsers: 'gerenciar operadores, usuários e permissões',
  canViewAuditLogs: 'consultar a trilha de auditoria',
  canSellExpiredBatch: 'autorizar venda de lote vencido',
  canManageGoals: 'gerenciar metas de venda e regras de comissão',
  canApproveCommissions: 'aprovar e pagar comissões',
  canSendAnnouncements: 'enviar comunicados internos',
};

export function mapOperator(row: typeof operators.$inferSelect): OperatorDTO {
  return {
    id: row.id,
    name: row.name,
    login: row.login ?? null,
    hasPassword: Boolean(row.passwordHash && row.passwordHash.length > 0),
    role: row.role,
    hasPin: Boolean(row.pinCode && row.pinCode.length > 0),
    defaultCommissionPercent: Number(row.defaultCommissionPercent ?? 0),
    failedLoginAttempts: row.failedLoginAttempts ?? 0,
    lockedUntil: row.lockedUntil ? row.lockedUntil.toISOString() : null,
    lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
    canCancelSale: row.canCancelSale,
    canRefundSale: row.canRefundSale,
    canOverrideDiscount: row.canOverrideDiscount,
    maxDiscountPercent: Number(row.maxDiscountPercent),
    canApproveInventory: row.canApproveInventory,
    canManagePromotions: row.canManagePromotions,
    canManageSettings: row.canManageSettings,
    canOpenCloseCash: row.canOpenCloseCash,
    canSell: row.canSell,
    canChangePrices: row.canChangePrices,
    canViewCostsMargins: row.canViewCostsMargins,
    canManageProducts: row.canManageProducts,
    canAdjustStock: row.canAdjustStock,
    canManageCustomers: row.canManageCustomers,
    canAuthorizeCredit: row.canAuthorizeCredit,
    canReceivePayments: row.canReceivePayments,
    canReversePayments: row.canReversePayments,
    canViewFinancialReports: row.canViewFinancialReports,
    canManageUsers: row.canManageUsers,
    canViewAuditLogs: row.canViewAuditLogs,
    canSellExpiredBatch: row.canSellExpiredBatch,
    canManageGoals: row.canManageGoals,
    canApproveCommissions: row.canApproveCommissions,
    canSendAnnouncements: row.canSendAnnouncements,
    active: row.active,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function getRolePermissionDefaults(
  role: 'admin' | 'manager' | 'cashier' | 'custom'
): Partial<Record<OperatorPermission, boolean>> & { maxDiscountPercent?: number } {
  if (role === 'admin') {
    return {
      canCancelSale: true,
      canRefundSale: true,
      canOverrideDiscount: true,
      maxDiscountPercent: 100,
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
    };
  }
  if (role === 'manager') {
    return {
      canCancelSale: true,
      canRefundSale: true,
      canOverrideDiscount: true,
      maxDiscountPercent: 50,
      canApproveInventory: true,
      canManagePromotions: true,
      canManageSettings: false,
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
      canManageUsers: false,
      canViewAuditLogs: true,
      canSellExpiredBatch: false,
      canManageGoals: true,
      canApproveCommissions: true,
      canSendAnnouncements: true,
    };
  }
  if (role === 'cashier') {
    return {
      canCancelSale: false,
      canRefundSale: false,
      canOverrideDiscount: false,
      maxDiscountPercent: 10,
      canApproveInventory: false,
      canManagePromotions: false,
      canManageSettings: false,
      canOpenCloseCash: true,
      canSell: true,
      canChangePrices: false,
      canViewCostsMargins: false,
      canManageProducts: false,
      canAdjustStock: false,
      canManageCustomers: true,
      canAuthorizeCredit: false,
      canReceivePayments: true,
      canReversePayments: false,
      canViewFinancialReports: false,
      canManageUsers: false,
      canViewAuditLogs: false,
      canSellExpiredBatch: false,
      canManageGoals: false,
      canApproveCommissions: false,
      canSendAnnouncements: false,
    };
  }
  return {};
}

export async function listOperators(
  ctx: DatabaseContext,
  options: { includeInactive?: boolean } = {}
): Promise<OperatorDTO[]> {
  const rows = await ctx.db
    .select()
    .from(operators)
    .where(options.includeInactive ? undefined : eq(operators.active, true))
    .orderBy(operators.name);

  return rows.map(mapOperator);
}

export async function getOperatorById(ctx: DatabaseContext, id: string): Promise<OperatorDTO> {
  const rows = await ctx.db.select().from(operators).where(eq(operators.id, id)).limit(1);
  if (rows.length === 0) {
    throw new AppError(404, 'OPERATOR_NOT_FOUND', 'Operador não encontrado.');
  }
  return mapOperator(rows[0]);
}

export type OperatorCreateInput = {
  id?: string;
  name: string;
  login?: string | null;
  passwordHash?: string | null;
  role: 'admin' | 'manager' | 'cashier' | 'custom';
  pinCode?: string | null;
  defaultCommissionPercent?: number;
  canCancelSale?: boolean;
  canRefundSale?: boolean;
  canOverrideDiscount?: boolean;
  maxDiscountPercent?: number;
  canApproveInventory?: boolean;
  canManagePromotions?: boolean;
  canManageSettings?: boolean;
  canOpenCloseCash?: boolean;
  canSell?: boolean;
  canChangePrices?: boolean;
  canViewCostsMargins?: boolean;
  canManageProducts?: boolean;
  canAdjustStock?: boolean;
  canManageCustomers?: boolean;
  canAuthorizeCredit?: boolean;
  canReceivePayments?: boolean;
  canReversePayments?: boolean;
  canViewFinancialReports?: boolean;
  canManageUsers?: boolean;
  canViewAuditLogs?: boolean;
  canSellExpiredBatch?: boolean;
  canManageGoals?: boolean;
  canApproveCommissions?: boolean;
  canSendAnnouncements?: boolean;
  active?: boolean;
};

export async function createOperator(
  ctx: DatabaseContext,
  input: OperatorCreateInput,
  actor?: OperatorDTO | null
): Promise<OperatorDTO> {
  const now = new Date();
  const id = input.id ?? makeId('op');
  const normalizedLogin = input.login?.trim().toLowerCase() || null;

  if (normalizedLogin) {
    const dup = await ctx.db
      .select({ id: operators.id })
      .from(operators)
      .where(sql`LOWER(${operators.login}) = ${normalizedLogin}`)
      .limit(1);
    if (dup.length > 0) {
      throw new AppError(409, 'LOGIN_ALREADY_EXISTS', 'Já existe um operador com este login.');
    }
  }

  const defaults = getRolePermissionDefaults(input.role);

  const created = await ctx.db.transaction(async (tx) => {
    const [row] = await tx
      .insert(operators)
      .values({
        id,
        name: input.name.trim(),
        login: normalizedLogin,
        passwordHash: input.passwordHash ?? null,
        role: input.role,
        pinCode: input.pinCode ?? null,
        defaultCommissionPercent: (input.defaultCommissionPercent ?? 0).toFixed(2),
        canCancelSale: input.canCancelSale ?? defaults.canCancelSale ?? false,
        canRefundSale: input.canRefundSale ?? defaults.canRefundSale ?? false,
        canOverrideDiscount: input.canOverrideDiscount ?? defaults.canOverrideDiscount ?? false,
        maxDiscountPercent: (
          input.maxDiscountPercent ??
          defaults.maxDiscountPercent ??
          10
        ).toFixed(2),
        canApproveInventory: input.canApproveInventory ?? defaults.canApproveInventory ?? false,
        canManagePromotions: input.canManagePromotions ?? defaults.canManagePromotions ?? false,
        canManageSettings: input.canManageSettings ?? defaults.canManageSettings ?? false,
        canOpenCloseCash: input.canOpenCloseCash ?? defaults.canOpenCloseCash ?? false,
        canSell: input.canSell ?? defaults.canSell ?? true,
        canChangePrices: input.canChangePrices ?? defaults.canChangePrices ?? false,
        canViewCostsMargins: input.canViewCostsMargins ?? defaults.canViewCostsMargins ?? false,
        canManageProducts: input.canManageProducts ?? defaults.canManageProducts ?? false,
        canAdjustStock: input.canAdjustStock ?? defaults.canAdjustStock ?? false,
        canManageCustomers: input.canManageCustomers ?? defaults.canManageCustomers ?? true,
        canAuthorizeCredit: input.canAuthorizeCredit ?? defaults.canAuthorizeCredit ?? false,
        canReceivePayments: input.canReceivePayments ?? defaults.canReceivePayments ?? true,
        canReversePayments: input.canReversePayments ?? defaults.canReversePayments ?? false,
        canViewFinancialReports:
          input.canViewFinancialReports ?? defaults.canViewFinancialReports ?? false,
        canManageUsers: input.canManageUsers ?? defaults.canManageUsers ?? false,
        canViewAuditLogs: input.canViewAuditLogs ?? defaults.canViewAuditLogs ?? false,
        canSellExpiredBatch: input.canSellExpiredBatch ?? defaults.canSellExpiredBatch ?? false,
        canManageGoals: input.canManageGoals ?? defaults.canManageGoals ?? false,
        canApproveCommissions:
          input.canApproveCommissions ?? defaults.canApproveCommissions ?? false,
        canSendAnnouncements:
          input.canSendAnnouncements ?? defaults.canSendAnnouncements ?? false,
        active: input.active ?? true,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const dto = mapOperator(row);
    await recordAuditLog(tx, {
      module: 'operators',
      action: 'operator_created',
      entityType: 'operator',
      entityId: dto.id,
      operatorId: actor?.id ?? null,
      operatorName: actor?.name ?? 'Sistema',
      summary: `Operador "${dto.name}" (${dto.role}) criado`,
      newValues: {
        id: dto.id,
        name: dto.name,
        login: dto.login,
        role: dto.role,
        active: dto.active,
      },
    });
    return dto;
  });

  return created;
}

export async function updateOperator(
  ctx: DatabaseContext,
  id: string,
  input: Partial<OperatorCreateInput>,
  actor?: OperatorDTO | null
): Promise<OperatorDTO> {
  const existingRows = await ctx.db
    .select()
    .from(operators)
    .where(eq(operators.id, id))
    .limit(1);
  if (existingRows.length === 0) {
    throw new AppError(404, 'OPERATOR_NOT_FOUND', 'Operador não encontrado.');
  }
  const current = existingRows[0];
  const prevDto = mapOperator(current);

  const normalizedLogin =
    input.login === undefined ? current.login : input.login?.trim().toLowerCase() || null;

  if (normalizedLogin && normalizedLogin !== (current.login ?? '').toLowerCase()) {
    const dup = await ctx.db
      .select({ id: operators.id })
      .from(operators)
      .where(sql`LOWER(${operators.login}) = ${normalizedLogin} AND ${operators.id} <> ${id}`)
      .limit(1);
    if (dup.length > 0) {
      throw new AppError(409, 'LOGIN_ALREADY_EXISTS', 'Já existe outro operador com este login.');
    }
  }

  // Prevent deactivating or removing admin rights from the last active admin
  const nextActive = input.active ?? current.active;
  const nextRole = input.role ?? current.role;
  const nextCanManageUsers = input.canManageUsers ?? current.canManageUsers;
  if (
    current.role === 'admin' &&
    (!nextActive || nextRole !== 'admin' || !nextCanManageUsers)
  ) {
    const otherAdmins = await ctx.db
      .select({ id: operators.id })
      .from(operators)
      .where(
        and(
          eq(operators.role, 'admin'),
          eq(operators.active, true),
          sql`${operators.id} <> ${id}`
        )
      )
      .limit(1);
    if (otherAdmins.length === 0) {
      throw new AppError(
        409,
        'LAST_ADMIN_PROTECTED',
        'Não é possível desativar ou remover privilégios do único administrador ativo.'
      );
    }
  }

  const updatedDto = await ctx.db.transaction(async (tx) => {
    const [updated] = await tx
      .update(operators)
      .set({
        name: input.name !== undefined ? input.name.trim() : current.name,
        login: normalizedLogin,
        role: nextRole,
        pinCode: input.pinCode !== undefined ? input.pinCode : current.pinCode,
        defaultCommissionPercent:
          input.defaultCommissionPercent !== undefined
            ? input.defaultCommissionPercent.toFixed(2)
            : current.defaultCommissionPercent,
        canCancelSale: input.canCancelSale ?? current.canCancelSale,
        canRefundSale: input.canRefundSale ?? current.canRefundSale,
        canOverrideDiscount: input.canOverrideDiscount ?? current.canOverrideDiscount,
        maxDiscountPercent:
          input.maxDiscountPercent !== undefined
            ? input.maxDiscountPercent.toFixed(2)
            : current.maxDiscountPercent,
        canApproveInventory: input.canApproveInventory ?? current.canApproveInventory,
        canManagePromotions: input.canManagePromotions ?? current.canManagePromotions,
        canManageSettings: input.canManageSettings ?? current.canManageSettings,
        canOpenCloseCash: input.canOpenCloseCash ?? current.canOpenCloseCash,
        canSell: input.canSell ?? current.canSell,
        canChangePrices: input.canChangePrices ?? current.canChangePrices,
        canViewCostsMargins: input.canViewCostsMargins ?? current.canViewCostsMargins,
        canManageProducts: input.canManageProducts ?? current.canManageProducts,
        canAdjustStock: input.canAdjustStock ?? current.canAdjustStock,
        canManageCustomers: input.canManageCustomers ?? current.canManageCustomers,
        canAuthorizeCredit: input.canAuthorizeCredit ?? current.canAuthorizeCredit,
        canReceivePayments: input.canReceivePayments ?? current.canReceivePayments,
        canReversePayments: input.canReversePayments ?? current.canReversePayments,
        canViewFinancialReports:
          input.canViewFinancialReports ?? current.canViewFinancialReports,
        canManageUsers: nextCanManageUsers,
        canViewAuditLogs: input.canViewAuditLogs ?? current.canViewAuditLogs,
        canSellExpiredBatch: input.canSellExpiredBatch ?? current.canSellExpiredBatch,
        canManageGoals: input.canManageGoals ?? current.canManageGoals,
        canApproveCommissions: input.canApproveCommissions ?? current.canApproveCommissions,
        canSendAnnouncements: input.canSendAnnouncements ?? current.canSendAnnouncements,
        active: nextActive,
        updatedAt: new Date(),
      })
      .where(eq(operators.id, id))
      .returning();

    if (!nextActive) {
      await tx
        .update(authSessions)
        .set({ revokedAt: new Date() })
        .where(eq(authSessions.operatorId, id));
    }

    const dto = mapOperator(updated);
    await recordAuditLog(tx, {
      module: 'operators',
      action: 'operator_updated',
      entityType: 'operator',
      entityId: dto.id,
      operatorId: actor?.id ?? null,
      operatorName: actor?.name ?? 'Sistema',
      summary: `Permissões/cadastro do operador "${dto.name}" atualizados`,
      previousValues: {
        name: prevDto.name,
        login: prevDto.login,
        role: prevDto.role,
        active: prevDto.active,
        maxDiscountPercent: prevDto.maxDiscountPercent,
        canCancelSale: prevDto.canCancelSale,
        canRefundSale: prevDto.canRefundSale,
        canManageUsers: prevDto.canManageUsers,
      },
      newValues: {
        name: dto.name,
        login: dto.login,
        role: dto.role,
        active: dto.active,
        maxDiscountPercent: dto.maxDiscountPercent,
        canCancelSale: dto.canCancelSale,
        canRefundSale: dto.canRefundSale,
        canManageUsers: dto.canManageUsers,
      },
    });
    return dto;
  });

  return updatedDto;
}

export async function resolveOperatorWithPermission(
  executor: DatabaseContext['db'],
  operatorId?: string | null,
  requiredPermission?: OperatorPermission
): Promise<OperatorDTO | null> {
  if (!operatorId) {
    return null;
  }

  const rows = await executor
    .select()
    .from(operators)
    .where(eq(operators.id, operatorId))
    .limit(1);

  if (rows.length === 0) {
    throw new AppError(404, 'OPERATOR_NOT_FOUND', 'Operador informado não encontrado.');
  }

  const op = mapOperator(rows[0]);
  if (!op.active) {
    throw new AppError(403, 'OPERATOR_INACTIVE', `Operador "${op.name}" está inativo.`);
  }

  if (requiredPermission && !op[requiredPermission]) {
    throw new AppError(
      403,
      'PERMISSION_DENIED',
      `Operador "${op.name}" não tem permissão para ${PERMISSION_LABELS[requiredPermission]}.`
    );
  }

  return op;
}

export async function recordAuditLog(
  executor: DatabaseContext['db'],
  input: {
    module?: string;
    action: string;
    entityType: string;
    entityId: string;
    operatorId?: string | null;
    operatorName?: string | null;
    summary: string;
    details?: Record<string, unknown>;
    previousValues?: Record<string, unknown> | null;
    newValues?: Record<string, unknown> | null;
    reason?: string | null;
    outcome?: 'success' | 'denied' | 'error';
    technicalContext?: Record<string, unknown> | null;
  }
): Promise<void> {
  await executor.insert(auditLogs).values({
    id: makeId('aud'),
    module: input.module ?? 'general',
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    operatorId: input.operatorId ?? null,
    operatorName:
      (input.operatorName && input.operatorName.trim()) || 'Sistema / Operador Principal',
    summary: input.summary,
    detailsJson: input.details ?? {},
    previousValuesJson: input.previousValues ?? null,
    newValuesJson: input.newValues ?? null,
    reason: input.reason ?? null,
    outcome: input.outcome ?? 'success',
    technicalContext: input.technicalContext ?? null,
    createdAt: new Date(),
  });
}

export async function listAuditLogs(
  ctx: DatabaseContext,
  options: {
    entityType?: string;
    entityId?: string;
    module?: string;
    action?: string;
    operatorId?: string;
    outcome?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
    limit?: number;
  } = {}
): Promise<AuditLogDTO[]> {
  const conditions = [];
  if (options.entityType) conditions.push(eq(auditLogs.entityType, options.entityType));
  if (options.entityId) conditions.push(eq(auditLogs.entityId, options.entityId));
  if (options.module) conditions.push(eq(auditLogs.module, options.module));
  if (options.action) conditions.push(eq(auditLogs.action, options.action));
  if (options.operatorId) conditions.push(eq(auditLogs.operatorId, options.operatorId));
  if (options.outcome) conditions.push(eq(auditLogs.outcome, options.outcome));
  if (options.startDate) {
    conditions.push(gte(auditLogs.createdAt, new Date(`${options.startDate}T00:00:00.000Z`)));
  }
  if (options.endDate) {
    conditions.push(lte(auditLogs.createdAt, new Date(`${options.endDate}T23:59:59.999Z`)));
  }
  if (options.search && options.search.trim()) {
    const term = `%${options.search.trim().toLowerCase()}%`;
    conditions.push(
      or(
        sql`LOWER(${auditLogs.summary}) LIKE ${term}`,
        sql`LOWER(${auditLogs.operatorName}) LIKE ${term}`,
        sql`LOWER(${auditLogs.entityId}) LIKE ${term}`,
        sql`LOWER(${auditLogs.action}) LIKE ${term}`
      )
    );
  }

  const rows = await ctx.db
    .select()
    .from(auditLogs)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(auditLogs.createdAt))
    .limit(Math.min(Math.max(options.limit ?? 200, 1), 500));

  return rows.map((r) => ({
    id: r.id,
    module: r.module ?? 'general',
    action: r.action,
    entityType: r.entityType,
    entityId: r.entityId,
    operatorId: r.operatorId,
    operatorName: r.operatorName,
    summary: r.summary,
    details: (r.detailsJson ?? {}) as Record<string, unknown>,
    previousValues: (r.previousValuesJson ?? null) as Record<string, unknown> | null,
    newValues: (r.newValuesJson ?? null) as Record<string, unknown> | null,
    reason: r.reason ?? null,
    outcome: r.outcome ?? 'success',
    technicalContext: (r.technicalContext ?? null) as Record<string, unknown> | null,
    createdAt: r.createdAt.toISOString(),
  }));
}
