import { and, desc, eq, inArray, notInArray } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import {
  accountsPayable,
  cashSessions,
  customerReceivables,
  customers,
  notifications,
  purchases,
  sales,
  suppliers,
} from '../db/schema';
import { AppError } from '../utils/errors';
import { centsToReais } from '../utils/money';
import { listBatches } from './batches.service';
import { makeId } from './categories.service';
import { toLocalIsoDate } from './cash.service';
import { resolveEffectiveReceivableStatus } from './customers.service';
import { listSalesGoals } from './goalsCommissions.service';
import { listInventoryCounts } from './inventoryCounts.service';
import { recordAuditLog, type OperatorDTO } from './operators.service';
import { resolveEffectivePayableStatus } from './payables.service';
import { listProducts } from './products.service';
import { getCommercialSettings } from './settings.service';

export interface NotificationDTO {
  id: string;
  eventKey: string;
  category: string;
  severity: 'info' | 'warning' | 'critical' | string;
  title: string;
  message: string;
  referenceType: string | null;
  referenceId: string | null;
  targetOperatorId: string | null;
  targetRole: string | null;
  isManual: boolean;
  createdBy: string | null;
  isRead: boolean;
  readAt: string | null;
  dismissed: boolean;
  createdAt: string;
  updatedAt: string;
}

interface CandidateAlert {
  eventKey: string;
  category: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  referenceType: string | null;
  referenceId: string | null;
  targetOperatorId?: string | null;
  targetRole?: string | null;
}

function addDaysToIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function mapNotificationRow(n: typeof notifications.$inferSelect): NotificationDTO {
  return {
    id: n.id,
    eventKey: n.eventKey,
    category: n.category,
    severity: n.severity,
    title: n.title,
    message: n.message,
    referenceType: n.referenceType,
    referenceId: n.referenceId,
    targetOperatorId: n.targetOperatorId ?? null,
    targetRole: n.targetRole ?? null,
    isManual: Boolean(n.isManual),
    createdBy: n.createdBy ?? null,
    isRead: n.isRead,
    readAt: n.readAt ? n.readAt.toISOString() : null,
    dismissed: n.dismissed,
    createdAt: n.createdAt.toISOString(),
    updatedAt: n.updatedAt.toISOString(),
  };
}

export async function syncNotifications(
  ctx: DatabaseContext,
  scopeFilter?: { operatorId?: string | null; role?: string | null }
): Promise<{
  notifications: NotificationDTO[];
  unreadCount: number;
}> {
  const today = new Date();
  const todayIso = toLocalIsoDate(today);
  const soonIso = addDaysToIsoDate(todayIso, 3);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayIso = toLocalIsoDate(yesterday);
  const monthPrefix = todayIso.slice(0, 7);

  const [
    settings,
    prods,
    batches,
    payableRows,
    supplierRows,
    receivableRows,
    customerRows,
    draftPurchases,
    openCashSessions,
    invCounts,
    recentSales,
    activeGoals,
  ] = await Promise.all([
    getCommercialSettings(ctx),
    listProducts(ctx, { status: 'active' }),
    listBatches(ctx),
    ctx.db.select().from(accountsPayable),
    ctx.db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers),
    ctx.db.select().from(customerReceivables),
    ctx.db.select({ id: customers.id, name: customers.name }).from(customers),
    ctx.db.select().from(purchases).where(eq(purchases.status, 'draft')),
    ctx.db.select().from(cashSessions).where(eq(cashSessions.status, 'open')),
    listInventoryCounts(ctx),
    ctx.db
      .select()
      .from(sales)
      .where(inArray(sales.status, ['completed', 'partially_returned', 'returned'])),
    listSalesGoals(ctx, { activeOnly: true }),
  ]);

  const supMap = new Map(supplierRows.map((s) => [s.id, s.name]));
  const custMap = new Map(customerRows.map((c) => [c.id, c.name]));

  const candidates: CandidateAlert[] = [];

  // 1 & 2. Low stock & out of stock
  if (settings.lowStockAlertEnabled) {
    for (const p of prods) {
      if (p.stockStatus === 'out') {
        candidates.push({
          eventKey: `out_of_stock:${p.id}`,
          category: 'out_of_stock',
          severity: 'critical',
          title: `Produto sem estoque: ${p.name}`,
          message: `Saldo atual zerado (${p.stock} ${p.unit}). Recomenda-se reposição imediata.`,
          referenceType: 'product',
          referenceId: p.id,
        });
      } else if (p.stockStatus === 'low') {
        candidates.push({
          eventKey: `low_stock:${p.id}`,
          category: 'low_stock',
          severity: 'warning',
          title: `Estoque baixo: ${p.name}`,
          message: `Saldo atual ${p.stock} ${p.unit} (mínimo: ${p.minStock} ${p.unit}).`,
          referenceType: 'product',
          referenceId: p.id,
        });
      }
    }
  }

  // 3 & 4. Expired & Expiring Soon batches
  for (const b of batches) {
    if (!b.active || b.qty <= 0) continue;
    if (b.expiryStatus === 'expired') {
      candidates.push({
        eventKey: `batch_expired:${b.id}`,
        category: 'batch_expired',
        severity: 'critical',
        title: `Lote vencido: ${b.productName} (${b.batchNumber})`,
        message: `Validade expirada em ${b.expiryDate}. Saldo restante no lote: ${b.qty}.`,
        referenceType: 'product_batch',
        referenceId: b.id,
      });
    } else if (b.expiryStatus === 'expiring_soon') {
      candidates.push({
        eventKey: `batch_expiring:${b.id}`,
        category: 'batch_expiring',
        severity: 'warning',
        title: `Lote próximo ao vencimento: ${b.productName}`,
        message: `Lote ${b.batchNumber} vence em ${b.expiryDate} (${b.daysUntilExpiry} dia(s), ${b.qty} un).`,
        referenceType: 'product_batch',
        referenceId: b.id,
      });
    }
  }

  // 5. Overdue payables
  for (const ap of payableRows) {
    const { effectiveStatus, remainingCents } = resolveEffectivePayableStatus(ap, todayIso);
    if (effectiveStatus === 'overdue') {
      const supName = supMap.get(ap.supplierId) ?? 'Fornecedor';
      candidates.push({
        eventKey: `payable_overdue:${ap.id}`,
        category: 'payable_overdue',
        severity: 'critical',
        title: `Conta a pagar vencida: ${supName}`,
        message: `${ap.description} — Vencimento ${ap.dueDate} — Em aberto: R$ ${centsToReais(remainingCents).toFixed(2)}.`,
        referenceType: 'account_payable',
        referenceId: ap.id,
      });
    }
  }

  // 6. Overdue & due-soon customer receivables
  for (const rec of receivableRows) {
    const { effectiveStatus, remainingCents } = resolveEffectiveReceivableStatus(rec, todayIso);
    const custName = custMap.get(rec.customerId) ?? 'Cliente';
    if (effectiveStatus === 'overdue') {
      candidates.push({
        eventKey: `receivable_overdue:${rec.id}`,
        category: 'receivable_overdue',
        severity: 'warning',
        title: `Crediário vencido: ${custName}`,
        message: `${rec.description} — Venceu em ${rec.dueDate} — Restante: R$ ${centsToReais(remainingCents).toFixed(2)}.`,
        referenceType: 'customer_receivable',
        referenceId: rec.id,
      });
    } else if (
      (effectiveStatus === 'pending' || effectiveStatus === 'partial') &&
      rec.dueDate >= todayIso &&
      rec.dueDate <= soonIso
    ) {
      candidates.push({
        eventKey: `receivable_due_soon:${rec.id}`,
        category: 'receivable_due_soon',
        severity: 'info',
        title: `Crediário a vencer: ${custName}`,
        message: `${rec.description} — Vence em ${rec.dueDate} — Saldo: R$ ${centsToReais(remainingCents).toFixed(2)}.`,
        referenceType: 'customer_receivable',
        referenceId: rec.id,
      });
    }
  }

  // 7. Pending draft purchases
  for (const pur of draftPurchases) {
    const supName = supMap.get(pur.supplierId) ?? 'Fornecedor';
    candidates.push({
      eventKey: `purchase_draft:${pur.id}`,
      category: 'purchase_pending',
      severity: 'info',
      title: `Compra aguardando recebimento: ${supName}`,
      message: `Compra ${pur.documentNumber ? `NF ${pur.documentNumber}` : pur.id} (R$ ${centsToReais(pur.totalCents).toFixed(2)}) está em rascunho.`,
      referenceType: 'purchase',
      referenceId: pur.id,
    });
  }

  // 8. Open cash session
  for (const cs of openCashSessions) {
    const hoursOpen = (today.getTime() - cs.openedAt.getTime()) / 3600000;
    candidates.push({
      eventKey: `cash_session_open:${cs.id}`,
      category: 'cash_open',
      severity: hoursOpen >= 12 ? 'warning' : 'info',
      title:
        hoursOpen >= 12
          ? 'Caixa aberto há mais de 12 horas'
          : 'Sessão de caixa aberta',
      message: `Caixa aberto por ${cs.openedBy} desde ${cs.openedAt.toLocaleString('pt-BR')}.`,
      referenceType: 'cash_session',
      referenceId: cs.id,
    });
  }

  // 9. Inventory divergences on open counts
  for (const inv of invCounts) {
    if (inv.status === 'open' && inv.divergentItemsCount > 0) {
      candidates.push({
        eventKey: `inventory_divergence:${inv.id}`,
        category: 'inventory_divergence',
        severity: 'warning',
        title: `Divergências no inventário: ${inv.title}`,
        message: `${inv.divergentItemsCount} produto(s) com diferença entre estoque contado e saldo do sistema.`,
        referenceType: 'inventory_count',
        referenceId: inv.id,
      });
    }
  }

  // 10. Sales goal alerts (storewide settings + active sales_goals)
  let todaySalesNet = 0;
  let yesterdaySalesNet = 0;
  let monthSalesNet = 0;
  for (const s of recentSales) {
    const net = Math.max(0, s.totalCents - s.returnedCents);
    const iso = toLocalIsoDate(s.soldAt);
    if (iso === todayIso) todaySalesNet += net;
    if (iso === yesterdayIso) yesterdaySalesNet += net;
    if (iso.startsWith(monthPrefix)) monthSalesNet += net;
  }

  if (settings.dailySalesGoalCents > 0 && todaySalesNet < settings.dailySalesGoalCents) {
    candidates.push({
      eventKey: `goal_daily_pending:${todayIso}`,
      category: 'sales_goal',
      severity: 'info',
      title: 'Meta diária de vendas em andamento',
      message: `Realizado hoje: R$ ${centsToReais(todaySalesNet).toFixed(2)} de R$ ${centsToReais(settings.dailySalesGoalCents).toFixed(2)} configurados.`,
      referenceType: 'settings',
      referenceId: 'dailySalesGoalCents',
    });
  }

  if (
    settings.dailySalesGoalCents > 0 &&
    yesterdaySalesNet > 0 &&
    yesterdaySalesNet < settings.dailySalesGoalCents
  ) {
    candidates.push({
      eventKey: `goal_daily_missed:${yesterdayIso}`,
      category: 'sales_goal',
      severity: 'warning',
      title: `Meta diária de ${yesterdayIso} não atingida`,
      message: `Vendas de ${yesterdayIso}: R$ ${centsToReais(yesterdaySalesNet).toFixed(2)} (meta: R$ ${centsToReais(settings.dailySalesGoalCents).toFixed(2)}).`,
      referenceType: 'settings',
      referenceId: 'dailySalesGoalCents',
    });
  }

  if (settings.monthlySalesGoalCents > 0 && monthSalesNet < settings.monthlySalesGoalCents) {
    candidates.push({
      eventKey: `goal_monthly_pending:${monthPrefix}`,
      category: 'sales_goal',
      severity: 'info',
      title: 'Acompanhamento da meta mensal',
      message: `Acumulado no mês: R$ ${centsToReais(monthSalesNet).toFixed(2)} de R$ ${centsToReais(settings.monthlySalesGoalCents).toFixed(2)}.`,
      referenceType: 'settings',
      referenceId: 'monthlySalesGoalCents',
    });
  }

  for (const g of activeGoals) {
    if (g.status === 'achieved' || g.status === 'near') {
      candidates.push({
        eventKey: `sales_goal_alert:${g.id}`,
        category: 'sales_goal',
        severity: g.status === 'achieved' ? 'info' : 'warning',
        title:
          g.status === 'achieved'
            ? `Meta atingida: ${g.title}`
            : `Meta próxima de ser atingida: ${g.title}`,
        message: `Realizado R$ ${centsToReais(g.achievedCents).toFixed(2)} de R$ ${centsToReais(g.targetCents).toFixed(2)} (${g.progressPercent.toFixed(1)}%).`,
        referenceType: 'sales_goal',
        referenceId: g.id,
        targetOperatorId: g.goalType === 'operator' ? g.operatorId : null,
      });
    }
  }

  const now = new Date();
  const activeKeys = candidates.map((c) => c.eventKey);

  // Upsert active automatic notifications deduplicated by eventKey
  for (const c of candidates) {
    await ctx.db
      .insert(notifications)
      .values({
        id: makeId('ntf'),
        eventKey: c.eventKey,
        category: c.category,
        severity: c.severity,
        title: c.title,
        message: c.message,
        referenceType: c.referenceType,
        referenceId: c.referenceId,
        targetOperatorId: c.targetOperatorId ?? null,
        targetRole: c.targetRole ?? null,
        isManual: false,
        createdBy: null,
        isRead: false,
        readAt: null,
        dismissed: false,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: notifications.eventKey,
        set: {
          severity: c.severity,
          title: c.title,
          message: c.message,
          targetOperatorId: c.targetOperatorId ?? null,
          targetRole: c.targetRole ?? null,
          updatedAt: now,
        },
      });
  }

  // Remove only resolved AUTOMATIC conditions (preserve manual announcements!)
  if (activeKeys.length > 0) {
    await ctx.db
      .delete(notifications)
      .where(
        and(
          eq(notifications.isManual, false),
          notInArray(notifications.eventKey, activeKeys)
        )
      );
  } else {
    await ctx.db
      .delete(notifications)
      .where(eq(notifications.isManual, false));
  }

  return listNotifications(ctx, scopeFilter);
}

export async function listNotifications(
  ctx: DatabaseContext,
  options: {
    includeDismissed?: boolean;
    operatorId?: string | null;
    role?: string | null;
  } = {}
): Promise<{
  notifications: NotificationDTO[];
  unreadCount: number;
}> {
  const rows = await ctx.db
    .select()
    .from(notifications)
    .where(options.includeDismissed ? undefined : eq(notifications.dismissed, false))
    .orderBy(desc(notifications.updatedAt), desc(notifications.createdAt));

  let mapped: NotificationDTO[] = rows.map(mapNotificationRow);

  if (options.operatorId || options.role) {
    mapped = mapped.filter((n) => {
      const matchesOp =
        !n.targetOperatorId ||
        (options.operatorId ? n.targetOperatorId === options.operatorId : false);
      const matchesRole =
        !n.targetRole ||
        (options.role ? n.targetRole === options.role : false);
      return matchesOp && matchesRole;
    });
  }

  const unreadCount = mapped.filter((n) => !n.isRead && !n.dismissed).length;
  return { notifications: mapped, unreadCount };
}

export async function createManualAnnouncement(
  ctx: DatabaseContext,
  input: {
    title: string;
    message: string;
    severity: 'info' | 'warning' | 'critical';
    targetOperatorId?: string | null;
    targetRole?: 'admin' | 'manager' | 'cashier' | 'custom' | null;
  },
  actor?: OperatorDTO | null
): Promise<NotificationDTO> {
  const id = makeId('ntf');
  const now = new Date();
  const createdBy = actor?.name ?? 'Administrador';

  const inserted = await ctx.db.transaction(async (tx) => {
    const rows = await tx
      .insert(notifications)
      .values({
        id,
        eventKey: `manual:${id}`,
        category: 'announcement',
        severity: input.severity,
        title: input.title.trim(),
        message: input.message.trim(),
        referenceType: 'announcement',
        referenceId: id,
        targetOperatorId: input.targetOperatorId ?? null,
        targetRole: input.targetRole ?? null,
        isManual: true,
        createdBy,
        isRead: false,
        readAt: null,
        dismissed: false,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    await recordAuditLog(tx, {
      module: 'notifications',
      action: 'announcement_created',
      entityType: 'notification',
      entityId: id,
      operatorId: actor?.id ?? null,
      operatorName: createdBy,
      summary: `Comunicado interno "${input.title.trim()}" enviado${input.targetRole ? ` para perfil ${input.targetRole}` : ''}.`,
      newValues: {
        title: input.title.trim(),
        severity: input.severity,
        targetOperatorId: input.targetOperatorId ?? null,
        targetRole: input.targetRole ?? null,
      },
    });

    return rows[0];
  });

  return mapNotificationRow(inserted);
}

export async function markNotificationRead(
  ctx: DatabaseContext,
  id: string,
  isRead = true
): Promise<NotificationDTO> {
  const now = new Date();
  const updated = await ctx.db
    .update(notifications)
    .set({
      isRead,
      readAt: isRead ? now : null,
      updatedAt: now,
    })
    .where(eq(notifications.id, id))
    .returning();

  if (updated.length === 0) {
    throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notificação não encontrada.');
  }

  return mapNotificationRow(updated[0]);
}

export async function dismissNotification(
  ctx: DatabaseContext,
  id: string
): Promise<void> {
  const updated = await ctx.db
    .update(notifications)
    .set({
      dismissed: true,
      isRead: true,
      readAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(notifications.id, id))
    .returning({ id: notifications.id });

  if (updated.length === 0) {
    throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notificação não encontrada.');
  }
}

export async function markAllNotificationsRead(ctx: DatabaseContext): Promise<void> {
  const now = new Date();
  await ctx.db
    .update(notifications)
    .set({
      isRead: true,
      readAt: now,
      updatedAt: now,
    })
    .where(and(eq(notifications.isRead, false), eq(notifications.dismissed, false)));
}
