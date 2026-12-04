import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import {
  categories,
  commissionRules,
  financialEntries,
  operators,
  products,
  saleItems,
  sales,
  salesCommissions,
  salesGoals,
} from '../db/schema';
import { AppError } from '../utils/errors';
import { centsToReais } from '../utils/money';
import { makeId } from './categories.service';
import { toLocalIsoDate } from './cash.service';
import { recordAuditLog, type OperatorDTO } from './operators.service';

export interface SalesGoalDTO {
  id: string;
  title: string;
  goalType: 'store' | 'operator' | 'category' | string;
  operatorId: string | null;
  operatorName: string | null;
  categoryName: string | null;
  periodType: string;
  startsAt: string;
  endsAt: string;
  targetCents: number;
  target: number;
  achievedCents: number;
  achieved: number;
  remainingCents: number;
  remaining: number;
  progressPercent: number;
  status: 'achieved' | 'near' | 'in_progress' | 'ended';
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CommissionRuleDTO {
  id: string;
  name: string;
  scope: 'global' | 'operator' | 'category' | 'product' | string;
  operatorId: string | null;
  operatorName: string | null;
  categoryName: string | null;
  productId: string | null;
  productName: string | null;
  ratePercent: number;
  priority: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SalesCommissionDTO {
  id: string;
  saleId: string;
  saleNumber: number | null;
  soldAt: string | null;
  operatorId: string;
  operatorName: string;
  ruleId: string | null;
  ratePercent: number;
  saleNetCents: number;
  saleNet: number;
  commissionCents: number;
  commission: number;
  reversedCents: number;
  reversed: number;
  netCommissionCents: number;
  netCommission: number;
  status: 'pending' | 'approved' | 'paid' | 'cancelled' | string;
  approvedBy: string | null;
  approvedAt: string | null;
  paidAt: string | null;
  financialEntryId: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SellerRankingDTO {
  operatorId: string;
  operatorName: string;
  salesCount: number;
  grossTotalCents: number;
  netTotalCents: number;
  averageTicketCents: number;
  commissionTotalCents: number;
  commissionPendingCents: number;
  commissionPaidCents: number;
}

export async function listSalesGoals(
  ctx: DatabaseContext,
  options: { activeOnly?: boolean; operatorId?: string } = {}
): Promise<SalesGoalDTO[]> {
  const conditions = [];
  if (options.activeOnly) conditions.push(eq(salesGoals.active, true));
  if (options.operatorId) conditions.push(eq(salesGoals.operatorId, options.operatorId));

  const todayIso = toLocalIsoDate(new Date());

  const [goalRows, opRows, saleRows, catRows] = await Promise.all([
    ctx.db
      .select()
      .from(salesGoals)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(salesGoals.endsAt), asc(salesGoals.title)),
    ctx.db.select({ id: operators.id, name: operators.name }).from(operators),
    ctx.db
      .select()
      .from(sales)
      .where(sql`${sales.status} <> 'cancelled'`),
    ctx.db.select().from(categories),
  ]);

  const opNameMap = new Map(opRows.map((o) => [o.id, o.name]));
  const catNameMap = new Map(catRows.map((c) => [c.id, c.name]));

  const hasCategoryGoals = goalRows.some((g) => g.goalType === 'category');
  let saleItemsWithCat: {
    saleId: string;
    categoryName: string;
    netValueCents: number;
  }[] = [];

  if (hasCategoryGoals && saleRows.length > 0) {
    const saleIds = saleRows.map((s) => s.id);
    const [siRows, prodRows] = await Promise.all([
      ctx.db.select().from(saleItems).where(inArray(saleItems.saleId, saleIds)),
      ctx.db.select({ id: products.id, categoryId: products.categoryId }).from(products),
    ]);
    const prodCatMap = new Map(
      prodRows.map((p) => [
        p.id,
        p.categoryId ? (catNameMap.get(p.categoryId) ?? 'Geral') : 'Geral',
      ])
    );
    const saleMap = new Map(saleRows.map((s) => [s.id, s]));

    saleItemsWithCat = siRows.map((si) => {
      const s = saleMap.get(si.saleId);
      const ratio = s && s.subtotalCents > 0 ? s.totalCents / s.subtotalCents : 1;
      const returnFactor = si.qty > 0 ? Math.max(0, si.qty - si.returnedQty) / si.qty : 0;
      const netValueCents = Math.round(si.lineTotalCents * ratio * returnFactor);
      return {
        saleId: si.saleId,
        categoryName: si.productId ? (prodCatMap.get(si.productId) ?? 'Geral') : 'Geral',
        netValueCents,
      };
    });
  }

  return goalRows.map((g) => {
    let achievedCents = 0;
    const inPeriodSales = saleRows.filter((s) => {
      const iso = toLocalIsoDate(s.soldAt);
      return iso >= g.startsAt && iso <= g.endsAt;
    });

    if (g.goalType === 'store') {
      achievedCents = inPeriodSales.reduce(
        (acc, s) => acc + Math.max(0, s.totalCents - s.returnedCents),
        0
      );
    } else if (g.goalType === 'operator' && g.operatorId) {
      achievedCents = inPeriodSales
        .filter((s) => s.operatorId === g.operatorId)
        .reduce((acc, s) => acc + Math.max(0, s.totalCents - s.returnedCents), 0);
    } else if (g.goalType === 'category' && g.categoryName) {
      const inPeriodIds = new Set(inPeriodSales.map((s) => s.id));
      const targetCat = g.categoryName.toLowerCase();
      achievedCents = saleItemsWithCat
        .filter(
          (si) => inPeriodIds.has(si.saleId) && si.categoryName.toLowerCase() === targetCat
        )
        .reduce((acc, si) => acc + si.netValueCents, 0);
    }

    const remainingCents = Math.max(0, g.targetCents - achievedCents);
    const progressPercent =
      g.targetCents > 0
        ? Math.min(999, Math.round((achievedCents / g.targetCents) * 10000) / 100)
        : 0;

    let status: SalesGoalDTO['status'] = 'in_progress';
    if (achievedCents >= g.targetCents) {
      status = 'achieved';
    } else if (todayIso > g.endsAt) {
      status = 'ended';
    } else if (progressPercent >= 80) {
      status = 'near';
    }

    return {
      id: g.id,
      title: g.title,
      goalType: g.goalType,
      operatorId: g.operatorId,
      operatorName: g.operatorId ? (opNameMap.get(g.operatorId) ?? null) : null,
      categoryName: g.categoryName,
      periodType: g.periodType,
      startsAt: g.startsAt,
      endsAt: g.endsAt,
      targetCents: g.targetCents,
      target: centsToReais(g.targetCents),
      achievedCents,
      achieved: centsToReais(achievedCents),
      remainingCents,
      remaining: centsToReais(remainingCents),
      progressPercent,
      status,
      active: g.active,
      createdAt: g.createdAt.toISOString(),
      updatedAt: g.updatedAt.toISOString(),
    };
  });
}

export async function createSalesGoal(
  ctx: DatabaseContext,
  input: {
    title: string;
    goalType: 'store' | 'operator' | 'category';
    operatorId?: string | null;
    categoryName?: string | null;
    periodType: 'daily' | 'weekly' | 'monthly' | 'custom';
    startsAt: string;
    endsAt: string;
    targetCents: number;
    active: boolean;
  },
  actor?: OperatorDTO | null
): Promise<SalesGoalDTO> {
  if (input.startsAt > input.endsAt) {
    throw new AppError(400, 'INVALID_GOAL_DATES', 'Data inicial da meta não pode ser maior que a data final.');
  }
  if (input.goalType === 'operator' && !input.operatorId) {
    throw new AppError(400, 'OPERATOR_REQUIRED', 'Selecione o vendedor/operador para metas individuais.');
  }
  if (input.goalType === 'category' && !input.categoryName) {
    throw new AppError(400, 'CATEGORY_REQUIRED', 'Selecione a categoria para metas por categoria.');
  }

  const now = new Date();
  const id = makeId('goal');

  await ctx.db.transaction(async (tx) => {
    await tx.insert(salesGoals).values({
      id,
      title: input.title.trim(),
      goalType: input.goalType,
      operatorId: input.goalType === 'operator' ? input.operatorId ?? null : null,
      categoryName: input.goalType === 'category' ? input.categoryName ?? null : null,
      periodType: input.periodType,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      targetCents: input.targetCents,
      active: input.active,
      createdAt: now,
      updatedAt: now,
    });

    await recordAuditLog(tx, {
      module: 'goals',
      action: 'sales_goal_created',
      entityType: 'sales_goal',
      entityId: id,
      operatorId: actor?.id ?? null,
      operatorName: actor?.name ?? 'Sistema',
      summary: `Meta de vendas "${input.title.trim()}" criada (R$ ${centsToReais(input.targetCents).toFixed(2)})`,
    });
  });

  const all = await listSalesGoals(ctx);
  return all.find((g) => g.id === id)!;
}

export async function updateSalesGoal(
  ctx: DatabaseContext,
  id: string,
  input: Partial<{
    title: string;
    goalType: 'store' | 'operator' | 'category';
    operatorId: string | null;
    categoryName: string | null;
    periodType: 'daily' | 'weekly' | 'monthly' | 'custom';
    startsAt: string;
    endsAt: string;
    targetCents: number;
    active: boolean;
  }>,
  actor?: OperatorDTO | null
): Promise<SalesGoalDTO> {
  const existing = await ctx.db.select().from(salesGoals).where(eq(salesGoals.id, id)).limit(1);
  if (existing.length === 0) {
    throw new AppError(404, 'GOAL_NOT_FOUND', 'Meta de vendas não encontrada.');
  }
  const cur = existing[0];
  const nextStart = input.startsAt ?? cur.startsAt;
  const nextEnd = input.endsAt ?? cur.endsAt;
  if (nextStart > nextEnd) {
    throw new AppError(400, 'INVALID_GOAL_DATES', 'Data inicial não pode ser maior que a final.');
  }

  await ctx.db.transaction(async (tx) => {
    await tx
      .update(salesGoals)
      .set({
        title: input.title !== undefined ? input.title.trim() : cur.title,
        goalType: input.goalType ?? cur.goalType,
        operatorId: input.operatorId !== undefined ? input.operatorId : cur.operatorId,
        categoryName: input.categoryName !== undefined ? input.categoryName : cur.categoryName,
        periodType: input.periodType ?? cur.periodType,
        startsAt: nextStart,
        endsAt: nextEnd,
        targetCents: input.targetCents ?? cur.targetCents,
        active: input.active ?? cur.active,
        updatedAt: new Date(),
      })
      .where(eq(salesGoals.id, id));

    await recordAuditLog(tx, {
      module: 'goals',
      action: 'sales_goal_updated',
      entityType: 'sales_goal',
      entityId: id,
      operatorId: actor?.id ?? null,
      operatorName: actor?.name ?? 'Sistema',
      summary: `Meta de vendas "${input.title?.trim() ?? cur.title}" atualizada`,
    });
  });

  const all = await listSalesGoals(ctx);
  return all.find((g) => g.id === id)!;
}

export async function listCommissionRules(
  ctx: DatabaseContext
): Promise<CommissionRuleDTO[]> {
  const [rows, opRows, prodRows] = await Promise.all([
    ctx.db
      .select()
      .from(commissionRules)
      .orderBy(asc(commissionRules.priority), asc(commissionRules.name)),
    ctx.db.select({ id: operators.id, name: operators.name }).from(operators),
    ctx.db.select({ id: products.id, name: products.name }).from(products),
  ]);

  const opMap = new Map(opRows.map((o) => [o.id, o.name]));
  const prodMap = new Map(prodRows.map((p) => [p.id, p.name]));

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    scope: r.scope,
    operatorId: r.operatorId,
    operatorName: r.operatorId ? (opMap.get(r.operatorId) ?? null) : null,
    categoryName: r.categoryName,
    productId: r.productId,
    productName: r.productId ? (prodMap.get(r.productId) ?? null) : null,
    ratePercent: Number(r.ratePercent),
    priority: r.priority,
    active: r.active,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function createCommissionRule(
  ctx: DatabaseContext,
  input: {
    name: string;
    scope: 'global' | 'operator' | 'category' | 'product';
    operatorId?: string | null;
    categoryName?: string | null;
    productId?: string | null;
    ratePercent: number;
    priority: number;
    active: boolean;
  },
  actor?: OperatorDTO | null
): Promise<CommissionRuleDTO> {
  if (input.scope === 'operator' && !input.operatorId) {
    throw new AppError(400, 'OPERATOR_REQUIRED', 'Informe o operador para regra por vendedor.');
  }
  if (input.scope === 'category' && !input.categoryName) {
    throw new AppError(400, 'CATEGORY_REQUIRED', 'Informe a categoria para regra por categoria.');
  }
  if (input.scope === 'product' && !input.productId) {
    throw new AppError(400, 'PRODUCT_REQUIRED', 'Informe o produto para regra por produto.');
  }

  const now = new Date();
  const id = makeId('crule');

  await ctx.db.transaction(async (tx) => {
    await tx.insert(commissionRules).values({
      id,
      name: input.name.trim(),
      scope: input.scope,
      operatorId: input.operatorId ?? null,
      categoryName: input.scope === 'category' ? input.categoryName ?? null : null,
      productId: input.scope === 'product' ? input.productId ?? null : null,
      ratePercent: input.ratePercent.toFixed(2),
      priority: input.priority,
      active: input.active,
      createdAt: now,
      updatedAt: now,
    });

    await recordAuditLog(tx, {
      module: 'commissions',
      action: 'commission_rule_created',
      entityType: 'commission_rule',
      entityId: id,
      operatorId: actor?.id ?? null,
      operatorName: actor?.name ?? 'Sistema',
      summary: `Regra de comissão "${input.name.trim()}" (${input.ratePercent}%) criada`,
    });
  });

  const all = await listCommissionRules(ctx);
  return all.find((r) => r.id === id)!;
}

export async function updateCommissionRule(
  ctx: DatabaseContext,
  id: string,
  input: Partial<{
    name: string;
    scope: 'global' | 'operator' | 'category' | 'product';
    operatorId: string | null;
    categoryName: string | null;
    productId: string | null;
    ratePercent: number;
    priority: number;
    active: boolean;
  }>,
  actor?: OperatorDTO | null
): Promise<CommissionRuleDTO> {
  const existing = await ctx.db
    .select()
    .from(commissionRules)
    .where(eq(commissionRules.id, id))
    .limit(1);
  if (existing.length === 0) {
    throw new AppError(404, 'COMMISSION_RULE_NOT_FOUND', 'Regra de comissão não encontrada.');
  }
  const cur = existing[0];

  await ctx.db.transaction(async (tx) => {
    await tx
      .update(commissionRules)
      .set({
        name: input.name !== undefined ? input.name.trim() : cur.name,
        scope: input.scope ?? cur.scope,
        operatorId: input.operatorId !== undefined ? input.operatorId : cur.operatorId,
        categoryName: input.categoryName !== undefined ? input.categoryName : cur.categoryName,
        productId: input.productId !== undefined ? input.productId : cur.productId,
        ratePercent:
          input.ratePercent !== undefined ? input.ratePercent.toFixed(2) : cur.ratePercent,
        priority: input.priority ?? cur.priority,
        active: input.active ?? cur.active,
        updatedAt: new Date(),
      })
      .where(eq(commissionRules.id, id));

    await recordAuditLog(tx, {
      module: 'commissions',
      action: 'commission_rule_updated',
      entityType: 'commission_rule',
      entityId: id,
      operatorId: actor?.id ?? null,
      operatorName: actor?.name ?? 'Sistema',
      summary: `Regra de comissão "${input.name?.trim() ?? cur.name}" atualizada`,
    });
  });

  const all = await listCommissionRules(ctx);
  return all.find((r) => r.id === id)!;
}

export async function calculateAndRecordSaleCommissionInTx(
  tx: DatabaseContext['db'],
  input: {
    saleId: string;
    operatorId: string | null;
    operatorName: string | null;
    subtotalCents: number;
    totalCents: number;
    items: {
      productId: string;
      categoryName: string;
      lineTotalCents: number;
    }[];
  }
): Promise<void> {
  if (!input.operatorId || input.totalCents <= 0) return;

  const existing = await tx
    .select({ id: salesCommissions.id })
    .from(salesCommissions)
    .where(
      and(
        eq(salesCommissions.saleId, input.saleId),
        eq(salesCommissions.operatorId, input.operatorId)
      )
    )
    .limit(1);
  if (existing.length > 0) return;

  const [opRows, activeRules] = await Promise.all([
    tx.select().from(operators).where(eq(operators.id, input.operatorId)).limit(1),
    tx
      .select()
      .from(commissionRules)
      .where(eq(commissionRules.active, true))
      .orderBy(asc(commissionRules.priority), asc(commissionRules.createdAt)),
  ]);

  if (opRows.length === 0) return;
  const op = opRows[0];
  const fallbackRate = Number(op.defaultCommissionPercent ?? 0);

  let totalCommissionCents = 0;
  let primaryRuleId: string | null = null;
  const netRatio = input.subtotalCents > 0 ? input.totalCents / input.subtotalCents : 1;
  let distributedNet = 0;

  for (let idx = 0; idx < input.items.length; idx++) {
    const item = input.items[idx];
    const netItemCents =
      idx === input.items.length - 1
        ? Math.max(0, input.totalCents - distributedNet)
        : Math.round(item.lineTotalCents * netRatio);
    distributedNet += netItemCents;

    const matchProduct = activeRules.find(
      (r) =>
        r.scope === 'product' &&
        r.productId === item.productId &&
        (!r.operatorId || r.operatorId === op.id)
    );
    const matchCategory = activeRules.find(
      (r) =>
        r.scope === 'category' &&
        r.categoryName?.toLowerCase() === item.categoryName.toLowerCase() &&
        (!r.operatorId || r.operatorId === op.id)
    );
    const matchOperator = activeRules.find(
      (r) => r.scope === 'operator' && r.operatorId === op.id
    );
    const matchGlobal = activeRules.find((r) => r.scope === 'global');

    const chosenRule = matchProduct ?? matchCategory ?? matchOperator ?? matchGlobal ?? null;
    const rate = chosenRule ? Number(chosenRule.ratePercent) : fallbackRate;
    if (!primaryRuleId && chosenRule) primaryRuleId = chosenRule.id;

    if (rate > 0 && netItemCents > 0) {
      totalCommissionCents += Math.round((netItemCents * rate) / 100);
    }
  }

  if (totalCommissionCents <= 0 && !primaryRuleId && fallbackRate <= 0) {
    return;
  }

  const effectiveRate =
    input.totalCents > 0
      ? Math.round((totalCommissionCents / input.totalCents) * 10000) / 100
      : fallbackRate;
  const now = new Date();

  await tx.insert(salesCommissions).values({
    id: makeId('comm'),
    saleId: input.saleId,
    operatorId: op.id,
    operatorName: input.operatorName ?? op.name,
    ruleId: primaryRuleId,
    ratePercent: effectiveRate.toFixed(2),
    saleNetCents: input.totalCents,
    commissionCents: totalCommissionCents,
    reversedCents: 0,
    status: 'pending',
    approvedBy: null,
    approvedAt: null,
    paidAt: null,
    financialEntryId: null,
    note: null,
    createdAt: now,
    updatedAt: now,
  });
}

export async function adjustCommissionForReturnInTx(
  tx: DatabaseContext['db'],
  input: {
    saleId: string;
    saleTotalCents: number;
    saleReturnedCents: number;
  }
): Promise<void> {
  const rows = await tx
    .select()
    .from(salesCommissions)
    .where(eq(salesCommissions.saleId, input.saleId));
  if (rows.length === 0) return;

  const now = new Date();
  const ratio =
    input.saleTotalCents > 0
      ? Math.min(1, input.saleReturnedCents / input.saleTotalCents)
      : 1;
  const newSaleNet = Math.max(0, input.saleTotalCents - input.saleReturnedCents);

  for (const comm of rows) {
    if (comm.status === 'cancelled') continue;
    const newReversedCents = Math.min(
      comm.commissionCents,
      Math.round(comm.commissionCents * ratio)
    );
    const shouldCancel = comm.status !== 'paid' && newReversedCents >= comm.commissionCents;

    await tx
      .update(salesCommissions)
      .set({
        saleNetCents: newSaleNet,
        reversedCents: newReversedCents,
        status: shouldCancel ? 'cancelled' : comm.status,
        note: `Ajustada proporcionalmente após devolução (R$ ${centsToReais(newReversedCents).toFixed(2)} estornado)`,
        updatedAt: now,
      })
      .where(eq(salesCommissions.id, comm.id));
  }
}

export async function cancelCommissionForSaleInTx(
  tx: DatabaseContext['db'],
  saleId: string,
  reason: string
): Promise<void> {
  const rows = await tx
    .select()
    .from(salesCommissions)
    .where(eq(salesCommissions.saleId, saleId));
  if (rows.length === 0) return;

  const now = new Date();
  for (const comm of rows) {
    if (comm.status === 'cancelled') continue;
    await tx
      .update(salesCommissions)
      .set({
        saleNetCents: 0,
        reversedCents: comm.commissionCents,
        status: comm.status === 'paid' ? 'paid' : 'cancelled',
        note: `Venda cancelada: ${reason}`,
        updatedAt: now,
      })
      .where(eq(salesCommissions.id, comm.id));
  }
}

export async function listSalesCommissions(
  ctx: DatabaseContext,
  options: { operatorId?: string; status?: string; startDate?: string; endDate?: string } = {}
): Promise<SalesCommissionDTO[]> {
  const conditions = [];
  if (options.operatorId) conditions.push(eq(salesCommissions.operatorId, options.operatorId));
  if (options.status && options.status !== 'all') {
    conditions.push(eq(salesCommissions.status, options.status));
  }

  const [rows, saleRows] = await Promise.all([
    ctx.db
      .select()
      .from(salesCommissions)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(salesCommissions.createdAt)),
    ctx.db
      .select({ id: sales.id, saleNumber: sales.saleNumber, soldAt: sales.soldAt })
      .from(sales),
  ]);

  const saleMap = new Map(saleRows.map((s) => [s.id, s]));

  let mapped: SalesCommissionDTO[] = rows.map((r) => {
    const s = saleMap.get(r.saleId);
    const netCommissionCents = Math.max(0, r.commissionCents - r.reversedCents);
    return {
      id: r.id,
      saleId: r.saleId,
      saleNumber: s?.saleNumber ?? null,
      soldAt: s?.soldAt ? s.soldAt.toISOString() : null,
      operatorId: r.operatorId,
      operatorName: r.operatorName,
      ruleId: r.ruleId,
      ratePercent: Number(r.ratePercent),
      saleNetCents: r.saleNetCents,
      saleNet: centsToReais(r.saleNetCents),
      commissionCents: r.commissionCents,
      commission: centsToReais(r.commissionCents),
      reversedCents: r.reversedCents,
      reversed: centsToReais(r.reversedCents),
      netCommissionCents,
      netCommission: centsToReais(netCommissionCents),
      status: r.status,
      approvedBy: r.approvedBy,
      approvedAt: r.approvedAt ? r.approvedAt.toISOString() : null,
      paidAt: r.paidAt ? r.paidAt.toISOString() : null,
      financialEntryId: r.financialEntryId,
      note: r.note,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  });

  if (options.startDate) {
    mapped = mapped.filter((m) => (m.soldAt ?? m.createdAt).slice(0, 10) >= options.startDate!);
  }
  if (options.endDate) {
    mapped = mapped.filter((m) => (m.soldAt ?? m.createdAt).slice(0, 10) <= options.endDate!);
  }

  return mapped;
}

export async function approveCommission(
  ctx: DatabaseContext,
  commissionId: string,
  actor?: OperatorDTO | null
): Promise<SalesCommissionDTO> {
  const existing = await ctx.db
    .select()
    .from(salesCommissions)
    .where(eq(salesCommissions.id, commissionId))
    .limit(1);
  if (existing.length === 0) {
    throw new AppError(404, 'COMMISSION_NOT_FOUND', 'Comissão não encontrada.');
  }
  const cur = existing[0];
  if (cur.status === 'cancelled') {
    throw new AppError(409, 'COMMISSION_CANCELLED', 'Comissão cancelada não pode ser aprovada.');
  }
  if (cur.status === 'paid') {
    throw new AppError(409, 'COMMISSION_ALREADY_PAID', 'Comissão já foi paga.');
  }

  const now = new Date();
  const approver = actor?.name ?? 'Administrador';

  await ctx.db.transaction(async (tx) => {
    await tx
      .update(salesCommissions)
      .set({
        status: 'approved',
        approvedBy: approver,
        approvedAt: now,
        updatedAt: now,
      })
      .where(eq(salesCommissions.id, commissionId));

    await recordAuditLog(tx, {
      module: 'commissions',
      action: 'commission_approved',
      entityType: 'sales_commission',
      entityId: commissionId,
      operatorId: actor?.id ?? null,
      operatorName: approver,
      summary: `Comissão de "${cur.operatorName}" aprovada (R$ ${centsToReais(Math.max(0, cur.commissionCents - cur.reversedCents)).toFixed(2)})`,
    });
  });

  const all = await listSalesCommissions(ctx);
  return all.find((c) => c.id === commissionId)!;
}

export async function payCommission(
  ctx: DatabaseContext,
  commissionId: string,
  input: {
    paymentMethod: string;
    settlementDate?: string;
    note?: string | null;
  },
  actor?: OperatorDTO | null
): Promise<SalesCommissionDTO> {
  const existing = await ctx.db
    .select()
    .from(salesCommissions)
    .where(eq(salesCommissions.id, commissionId))
    .limit(1);
  if (existing.length === 0) {
    throw new AppError(404, 'COMMISSION_NOT_FOUND', 'Comissão não encontrada.');
  }
  const cur = existing[0];
  if (cur.status === 'cancelled') {
    throw new AppError(409, 'COMMISSION_CANCELLED', 'Comissão cancelada não pode ser paga.');
  }
  if (cur.status === 'paid') {
    throw new AppError(409, 'COMMISSION_ALREADY_PAID', 'Esta comissão já foi paga.');
  }

  const netPayable = Math.max(0, cur.commissionCents - cur.reversedCents);
  if (netPayable <= 0) {
    throw new AppError(409, 'COMMISSION_ZERO_BALANCE', 'Comissão sem saldo positivo para pagamento.');
  }

  const now = new Date();
  const settlementDate = input.settlementDate ?? toLocalIsoDate(now);
  const financialEntryId = makeId('fin');
  const payer = actor?.name ?? 'Administrador';

  await ctx.db.transaction(async (tx) => {
    await tx.insert(financialEntries).values({
      id: financialEntryId,
      entryType: 'expense',
      originType: 'sales_commission',
      originId: cur.id,
      category: 'Comissões',
      description: `Pagamento de comissão — ${cur.operatorName}`,
      amountCents: netPayable,
      competenceDate: settlementDate,
      settlementDate,
      paymentMethod: input.paymentMethod,
      status: 'paid',
      notes: input.note ?? `Comissão sobre venda ${cur.saleId}`,
      idempotencyKey: null,
      createdAt: now,
      updatedAt: now,
    });

    await tx
      .update(salesCommissions)
      .set({
        status: 'paid',
        approvedBy: cur.approvedBy ?? payer,
        approvedAt: cur.approvedAt ?? now,
        paidAt: now,
        financialEntryId,
        note: input.note ?? cur.note,
        updatedAt: now,
      })
      .where(eq(salesCommissions.id, commissionId));

    await recordAuditLog(tx, {
      module: 'commissions',
      action: 'commission_paid',
      entityType: 'sales_commission',
      entityId: commissionId,
      operatorId: actor?.id ?? null,
      operatorName: payer,
      summary: `Pagamento de comissão para "${cur.operatorName}": R$ ${centsToReais(netPayable).toFixed(2)} via ${input.paymentMethod}`,
      details: { financialEntryId, netPayable, paymentMethod: input.paymentMethod },
    });
  });

  const all = await listSalesCommissions(ctx);
  return all.find((c) => c.id === commissionId)!;
}

export async function getSellersRanking(
  ctx: DatabaseContext,
  options: { startDate?: string; endDate?: string } = {}
): Promise<SellerRankingDTO[]> {
  const [opRows, saleRows, commRows] = await Promise.all([
    ctx.db.select().from(operators).where(eq(operators.active, true)),
    ctx.db.select().from(sales).where(sql`${sales.status} <> 'cancelled'`),
    ctx.db.select().from(salesCommissions),
  ]);

  const map = new Map<string, SellerRankingDTO>();
  for (const op of opRows) {
    map.set(op.id, {
      operatorId: op.id,
      operatorName: op.name,
      salesCount: 0,
      grossTotalCents: 0,
      netTotalCents: 0,
      averageTicketCents: 0,
      commissionTotalCents: 0,
      commissionPendingCents: 0,
      commissionPaidCents: 0,
    });
  }

  const saleIdsInPeriod = new Set<string>();
  for (const s of saleRows) {
    const iso = toLocalIsoDate(s.soldAt);
    if (options.startDate && iso < options.startDate) continue;
    if (options.endDate && iso > options.endDate) continue;
    saleIdsInPeriod.add(s.id);
    if (!s.operatorId) continue;

    const entry = map.get(s.operatorId) ?? {
      operatorId: s.operatorId,
      operatorName: s.operatorName ?? 'Operador',
      salesCount: 0,
      grossTotalCents: 0,
      netTotalCents: 0,
      averageTicketCents: 0,
      commissionTotalCents: 0,
      commissionPendingCents: 0,
      commissionPaidCents: 0,
    };
    entry.salesCount += 1;
    entry.grossTotalCents += s.totalCents;
    entry.netTotalCents += Math.max(0, s.totalCents - s.returnedCents);
    map.set(s.operatorId, entry);
  }

  for (const c of commRows) {
    if (c.status === 'cancelled') continue;
    if ((options.startDate || options.endDate) && !saleIdsInPeriod.has(c.saleId)) continue;
    const entry = map.get(c.operatorId);
    if (!entry) continue;
    const netComm = Math.max(0, c.commissionCents - c.reversedCents);
    entry.commissionTotalCents += netComm;
    if (c.status === 'paid') entry.commissionPaidCents += netComm;
    else entry.commissionPendingCents += netComm;
  }

  const ranking = Array.from(map.values()).map((r) => ({
    ...r,
    averageTicketCents: r.salesCount > 0 ? Math.round(r.netTotalCents / r.salesCount) : 0,
  }));

  ranking.sort((a, b) => b.netTotalCents - a.netTotalCents);
  return ranking;
}
