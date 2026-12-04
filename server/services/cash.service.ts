import { and, desc, eq, inArray } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import {
  cashMovements,
  cashSessions,
  financialEntries,
  payments,
  sales,
} from '../db/schema';
import { AppError } from '../utils/errors';
import { centsToReais } from '../utils/money';
import { makeId } from './categories.service';

export type CashMovementType = 'supply' | 'bleed' | 'expense' | 'withdrawal' | 'adjustment' | 'refund';

export interface CashMovementDTO {
  id: string;
  cashSessionId: string;
  movementType: CashMovementType | string;
  direction: 'in' | 'out' | string;
  amountCents: number;
  amount: number;
  description: string;
  responsible: string;
  notes: string;
  occurredAt: string;
  createdAt: string;
}

export interface PaymentMethodReconciliationDTO {
  method: string;
  transactionsCount: number;
  soldCents: number;
  sold: number;
  receivedImmediatelyCents: number;
  receivedImmediately: number;
  pendingSettlementCents: number;
  pendingSettlement: number;
  settlementStatus: 'immediate' | 'pending_settlement';
}

export interface PaymentReconciliationDTO {
  cashSessionId: string | null;
  startDate: string | null;
  endDate: string | null;
  salesCount: number;
  averageTicketCents: number;
  averageTicket: number;
  totalSoldCents: number;
  totalSold: number;
  totalReceivedImmediatelyCents: number;
  totalReceivedImmediately: number;
  totalPendingSettlementCents: number;
  totalPendingSettlement: number;
  byMethod: PaymentMethodReconciliationDTO[];
}

export interface CashSessionDTO {
  id: string;
  status: 'open' | 'closed' | string;
  openedAt: string;
  closedAt: string | null;
  openedBy: string;
  closedBy: string | null;
  openingBalanceCents: number;
  openingBalance: number;
  expectedCashCents: number;
  expectedCash: number;
  countedCashCents: number | null;
  countedCash: number | null;
  differenceCents: number | null;
  difference: number | null;
  cashSalesCents: number;
  cashSales: number;
  pixSalesCents: number;
  pixSales: number;
  debitSalesCents: number;
  debitSales: number;
  creditSalesCents: number;
  creditSales: number;
  totalSalesCents: number;
  totalSales: number;
  receivedImmediatelyCents: number;
  receivedImmediately: number;
  pendingSettlementCents: number;
  pendingSettlement: number;
  suppliesCents: number;
  supplies: number;
  bleedsCents: number;
  bleeds: number;
  cashExpensesCents: number;
  cashExpenses: number;
  withdrawalsCents: number;
  withdrawals: number;
  refundsCents: number;
  refunds: number;
  adjustmentsCents: number;
  adjustments: number;
  salesCount: number;
  movementsCount: number;
  openingNotes: string;
  closingNotes: string;
  movements: CashMovementDTO[];
  reconciliation: PaymentMethodReconciliationDTO[];
  createdAt: string;
  updatedAt: string;
}

export function toLocalIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function resolveDateRange(options: {
  preset?: string;
  startDate?: string;
  endDate?: string;
  referenceDate?: string;
}): { preset: string; startDate: string; endDate: string } {
  const todayIso =
    options.referenceDate && /^\d{4}-\d{2}-\d{2}$/.test(options.referenceDate)
      ? options.referenceDate
      : toLocalIsoDate(new Date());

  const [y, m, d] = todayIso.split('-').map(Number);
  const baseDate = new Date(y, m - 1, d);
  const preset = options.preset ?? 'thisMonth';

  if (
    preset === 'custom' &&
    options.startDate &&
    options.endDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(options.startDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(options.endDate)
  ) {
    if (options.startDate > options.endDate) {
      throw new AppError(400, 'INVALID_DATE_RANGE', 'Data inicial não pode ser maior que a data final.');
    }
    return { preset: 'custom', startDate: options.startDate, endDate: options.endDate };
  }

  if (
    options.startDate &&
    options.endDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(options.startDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(options.endDate) &&
    !options.preset
  ) {
    if (options.startDate > options.endDate) {
      throw new AppError(400, 'INVALID_DATE_RANGE', 'Data inicial não pode ser maior que a data final.');
    }
    return { preset: 'custom', startDate: options.startDate, endDate: options.endDate };
  }

  switch (preset) {
    case 'today':
      return { preset: 'today', startDate: todayIso, endDate: todayIso };
    case 'yesterday': {
      const prev = new Date(baseDate);
      prev.setDate(prev.getDate() - 1);
      const iso = toLocalIsoDate(prev);
      return { preset: 'yesterday', startDate: iso, endDate: iso };
    }
    case 'last7days': {
      const start = new Date(baseDate);
      start.setDate(start.getDate() - 6);
      return { preset: 'last7days', startDate: toLocalIsoDate(start), endDate: todayIso };
    }
    case 'last30days': {
      const start = new Date(baseDate);
      start.setDate(start.getDate() - 29);
      return { preset: 'last30days', startDate: toLocalIsoDate(start), endDate: todayIso };
    }
    case 'lastMonth': {
      const firstPrev = new Date(y, m - 2, 1);
      const lastPrev = new Date(y, m - 1, 0);
      return {
        preset: 'lastMonth',
        startDate: toLocalIsoDate(firstPrev),
        endDate: toLocalIsoDate(lastPrev),
      };
    }
    case 'thisMonth':
    default: {
      const firstThis = new Date(y, m - 1, 1);
      return {
        preset: 'thisMonth',
        startDate: toLocalIsoDate(firstThis),
        endDate: todayIso,
      };
    }
  }
}

export function isPgUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string; cause?: { code?: string; message?: string } };
  if (e.code === '23505' || e.cause?.code === '23505') return true;
  const msg = `${e.message ?? ''} ${e.cause?.message ?? ''}`.toLowerCase();
  return msg.includes('duplicate key') || msg.includes('unique constraint');
}

const ORDERED_METHODS = ['Dinheiro', 'Pix', 'Cartão Débito', 'Cartão Crédito'] as const;

export function buildReconciliationByMethod(
  paymentRows: { saleId: string; method: string; amountCents: number }[]
): {
  byMethod: PaymentMethodReconciliationDTO[];
  salesCount: number;
  totalSoldCents: number;
  totalReceivedImmediatelyCents: number;
  totalPendingSettlementCents: number;
  cashSalesCents: number;
  pixSalesCents: number;
  debitSalesCents: number;
  creditSalesCents: number;
} {
  const aggMap = new Map<
    string,
    { saleIds: Set<string>; soldCents: number }
  >();

  for (const m of ORDERED_METHODS) {
    aggMap.set(m, { saleIds: new Set(), soldCents: 0 });
  }

  const allSaleIds = new Set<string>();
  for (const row of paymentRows) {
    allSaleIds.add(row.saleId);
    const existing = aggMap.get(row.method) ?? { saleIds: new Set<string>(), soldCents: 0 };
    existing.saleIds.add(row.saleId);
    existing.soldCents += row.amountCents;
    aggMap.set(row.method, existing);
  }

  const byMethod: PaymentMethodReconciliationDTO[] = [];
  let totalSoldCents = 0;
  let totalReceivedImmediatelyCents = 0;
  let totalPendingSettlementCents = 0;

  for (const [method, data] of aggMap.entries()) {
    const isPendingSettlement = method === 'Cartão Crédito' || method === 'Crediário';
    const receivedImmediatelyCents = isPendingSettlement ? 0 : data.soldCents;
    const pendingSettlementCents = isPendingSettlement ? data.soldCents : 0;

    totalSoldCents += data.soldCents;
    totalReceivedImmediatelyCents += receivedImmediatelyCents;
    totalPendingSettlementCents += pendingSettlementCents;

    byMethod.push({
      method,
      transactionsCount: data.saleIds.size,
      soldCents: data.soldCents,
      sold: centsToReais(data.soldCents),
      receivedImmediatelyCents,
      receivedImmediately: centsToReais(receivedImmediatelyCents),
      pendingSettlementCents,
      pendingSettlement: centsToReais(pendingSettlementCents),
      settlementStatus: isPendingSettlement ? 'pending_settlement' : 'immediate',
    });
  }

  return {
    byMethod,
    salesCount: allSaleIds.size,
    totalSoldCents,
    totalReceivedImmediatelyCents,
    totalPendingSettlementCents,
    cashSalesCents: aggMap.get('Dinheiro')?.soldCents ?? 0,
    pixSalesCents: aggMap.get('Pix')?.soldCents ?? 0,
    debitSalesCents: aggMap.get('Cartão Débito')?.soldCents ?? 0,
    creditSalesCents: aggMap.get('Cartão Crédito')?.soldCents ?? 0,
  };
}

async function hydrateCashSessions(
  ctx: DatabaseContext,
  sessionRows: (typeof cashSessions.$inferSelect)[]
): Promise<CashSessionDTO[]> {
  if (sessionRows.length === 0) return [];
  const sessionIds = sessionRows.map((s) => s.id);

  const [movementRows, saleRows] = await Promise.all([
    ctx.db
      .select()
      .from(cashMovements)
      .where(inArray(cashMovements.cashSessionId, sessionIds))
      .orderBy(desc(cashMovements.occurredAt), desc(cashMovements.createdAt)),
    ctx.db
      .select({
        id: sales.id,
        cashSessionId: sales.cashSessionId,
        status: sales.status,
      })
      .from(sales)
      .where(
        and(
          inArray(sales.cashSessionId, sessionIds),
          inArray(sales.status, ['completed', 'partially_returned', 'returned', 'cancelled'])
        )
      ),
  ]);

  const saleIds = saleRows.map((s) => s.id);
  const saleToSession = new Map<string, string>();
  for (const s of saleRows) {
    if (s.cashSessionId) saleToSession.set(s.id, s.cashSessionId);
  }

  const paymentRows =
    saleIds.length > 0
      ? await ctx.db
          .select({
            saleId: payments.saleId,
            method: payments.method,
            amountCents: payments.amountCents,
          })
          .from(payments)
          .where(inArray(payments.saleId, saleIds))
      : [];

  const paymentsBySession = new Map<
    string,
    { saleId: string; method: string; amountCents: number }[]
  >();
  for (const pay of paymentRows) {
    const sessId = saleToSession.get(pay.saleId);
    if (!sessId) continue;
    const list = paymentsBySession.get(sessId) ?? [];
    list.push(pay);
    paymentsBySession.set(sessId, list);
  }

  const movementsBySession = new Map<string, CashMovementDTO[]>();
  for (const mov of movementRows) {
    const list = movementsBySession.get(mov.cashSessionId) ?? [];
    list.push({
      id: mov.id,
      cashSessionId: mov.cashSessionId,
      movementType: mov.movementType,
      direction: mov.direction,
      amountCents: mov.amountCents,
      amount: centsToReais(mov.amountCents),
      description: mov.description,
      responsible: mov.responsible,
      notes: mov.notes ?? '',
      occurredAt: mov.occurredAt.toISOString(),
      createdAt: mov.createdAt.toISOString(),
    });
    movementsBySession.set(mov.cashSessionId, list);
  }

  return sessionRows.map((sess) => {
    const sessMovs = movementsBySession.get(sess.id) ?? [];
    const sessPayments = paymentsBySession.get(sess.id) ?? [];
    const rec = buildReconciliationByMethod(sessPayments);

    let suppliesCents = 0;
    let bleedsCents = 0;
    let cashExpensesCents = 0;
    let withdrawalsCents = 0;
    let refundsCents = 0;
    let adjustmentsCents = 0;

    for (const m of sessMovs) {
      if (m.movementType === 'supply') suppliesCents += m.amountCents;
      else if (m.movementType === 'bleed') bleedsCents += m.amountCents;
      else if (m.movementType === 'expense') cashExpensesCents += m.amountCents;
      else if (m.movementType === 'withdrawal') withdrawalsCents += m.amountCents;
      else if (m.movementType === 'refund') refundsCents += m.amountCents;
      else if (m.movementType === 'adjustment') {
        adjustmentsCents += m.direction === 'in' ? m.amountCents : -m.amountCents;
      }
    }

    const isClosed = sess.status === 'closed';
    const cashSalesCents = isClosed && sess.cashSalesCents !== null ? sess.cashSalesCents : rec.cashSalesCents;
    const pixSalesCents = isClosed && sess.pixSalesCents !== null ? sess.pixSalesCents : rec.pixSalesCents;
    const debitSalesCents = isClosed && sess.debitSalesCents !== null ? sess.debitSalesCents : rec.debitSalesCents;
    const creditSalesCents = isClosed && sess.creditSalesCents !== null ? sess.creditSalesCents : rec.creditSalesCents;
    const finalSupplies = isClosed && sess.suppliesCents !== null ? sess.suppliesCents : suppliesCents;
    const finalBleeds = isClosed && sess.bleedsCents !== null ? sess.bleedsCents : bleedsCents;
    const finalCashExpenses = isClosed && sess.cashExpensesCents !== null ? sess.cashExpensesCents : cashExpensesCents;
    const finalWithdrawals = isClosed && sess.withdrawalsCents !== null ? sess.withdrawalsCents : withdrawalsCents;
    const finalAdjustments = isClosed && sess.adjustmentsCents !== null ? sess.adjustmentsCents : adjustmentsCents;

    const computedExpectedCashCents =
      sess.openingBalanceCents +
      cashSalesCents +
      finalSupplies -
      finalBleeds -
      finalCashExpenses -
      finalWithdrawals -
      refundsCents +
      finalAdjustments;

    const expectedCashCents =
      isClosed && sess.expectedCashCents !== null
        ? sess.expectedCashCents
        : computedExpectedCashCents;

    const totalSalesCents = cashSalesCents + pixSalesCents + debitSalesCents + creditSalesCents;
    const receivedImmediatelyCents = cashSalesCents + pixSalesCents + debitSalesCents;
    const pendingSettlementCents = creditSalesCents;

    return {
      id: sess.id,
      status: sess.status,
      openedAt: sess.openedAt.toISOString(),
      closedAt: sess.closedAt ? sess.closedAt.toISOString() : null,
      openedBy: sess.openedBy,
      closedBy: sess.closedBy,
      openingBalanceCents: sess.openingBalanceCents,
      openingBalance: centsToReais(sess.openingBalanceCents),
      expectedCashCents,
      expectedCash: centsToReais(expectedCashCents),
      countedCashCents: sess.countedCashCents,
      countedCash: sess.countedCashCents !== null ? centsToReais(sess.countedCashCents) : null,
      differenceCents: sess.differenceCents,
      difference: sess.differenceCents !== null ? centsToReais(sess.differenceCents) : null,
      cashSalesCents,
      cashSales: centsToReais(cashSalesCents),
      pixSalesCents,
      pixSales: centsToReais(pixSalesCents),
      debitSalesCents,
      debitSales: centsToReais(debitSalesCents),
      creditSalesCents,
      creditSales: centsToReais(creditSalesCents),
      totalSalesCents,
      totalSales: centsToReais(totalSalesCents),
      receivedImmediatelyCents,
      receivedImmediately: centsToReais(receivedImmediatelyCents),
      pendingSettlementCents,
      pendingSettlement: centsToReais(pendingSettlementCents),
      suppliesCents: finalSupplies,
      supplies: centsToReais(finalSupplies),
      bleedsCents: finalBleeds,
      bleeds: centsToReais(finalBleeds),
      cashExpensesCents: finalCashExpenses,
      cashExpenses: centsToReais(finalCashExpenses),
      withdrawalsCents: finalWithdrawals,
      withdrawals: centsToReais(finalWithdrawals),
      refundsCents,
      refunds: centsToReais(refundsCents),
      adjustmentsCents: finalAdjustments,
      adjustments: centsToReais(finalAdjustments),
      salesCount: rec.salesCount,
      movementsCount: sessMovs.length,
      openingNotes: sess.openingNotes ?? '',
      closingNotes: sess.closingNotes ?? '',
      movements: sessMovs,
      reconciliation: rec.byMethod,
      createdAt: sess.createdAt.toISOString(),
      updatedAt: sess.updatedAt.toISOString(),
    };
  });
}

export async function getActiveCashSession(ctx: DatabaseContext): Promise<CashSessionDTO | null> {
  const rows = await ctx.db
    .select()
    .from(cashSessions)
    .where(eq(cashSessions.status, 'open'))
    .limit(1);
  if (rows.length === 0) return null;
  const hydrated = await hydrateCashSessions(ctx, rows);
  return hydrated[0];
}

export async function listCashSessions(
  ctx: DatabaseContext,
  options: { status?: 'all' | 'open' | 'closed' } = {}
): Promise<CashSessionDTO[]> {
  const rows = await ctx.db
    .select()
    .from(cashSessions)
    .where(
      options.status && options.status !== 'all'
        ? eq(cashSessions.status, options.status)
        : undefined
    )
    .orderBy(desc(cashSessions.openedAt));
  return hydrateCashSessions(ctx, rows);
}

export async function getCashSessionById(
  ctx: DatabaseContext,
  id: string
): Promise<CashSessionDTO> {
  const rows = await ctx.db.select().from(cashSessions).where(eq(cashSessions.id, id)).limit(1);
  if (rows.length === 0) {
    throw new AppError(404, 'CASH_SESSION_NOT_FOUND', 'Sessão de caixa não encontrada.');
  }
  const hydrated = await hydrateCashSessions(ctx, rows);
  return hydrated[0];
}

export async function openCashSession(
  ctx: DatabaseContext,
  input: {
    id?: string;
    openingBalanceCents: number;
    openedBy: string;
    openingNotes?: string | null;
    idempotencyKey?: string | null;
  }
): Promise<{ session: CashSessionDTO; deduplicated: boolean }> {
  if (input.idempotencyKey) {
    const existing = await ctx.db
      .select()
      .from(cashSessions)
      .where(eq(cashSessions.openIdempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing.length > 0) {
      const hydrated = await hydrateCashSessions(ctx, existing);
      return { session: hydrated[0], deduplicated: true };
    }
  }

  const now = new Date();
  const sessionId = input.id ?? makeId('caixa');

  try {
    await ctx.db.transaction(async (tx) => {
      const openRows = await tx
        .select({ id: cashSessions.id })
        .from(cashSessions)
        .where(eq(cashSessions.status, 'open'))
        .limit(1);
      if (openRows.length > 0) {
        throw new AppError(
          409,
          'CASH_SESSION_ALREADY_OPEN',
          'Já existe uma sessão de caixa aberta. Feche o caixa atual antes de abrir outro.'
        );
      }

      await tx.insert(cashSessions).values({
        id: sessionId,
        status: 'open',
        openedAt: now,
        closedAt: null,
        openedBy: input.openedBy.trim(),
        closedBy: null,
        openingBalanceCents: input.openingBalanceCents,
        expectedCashCents: null,
        countedCashCents: null,
        differenceCents: null,
        cashSalesCents: null,
        pixSalesCents: null,
        debitSalesCents: null,
        creditSalesCents: null,
        suppliesCents: null,
        bleedsCents: null,
        cashExpensesCents: null,
        withdrawalsCents: null,
        adjustmentsCents: null,
        openingNotes: input.openingNotes ?? null,
        closingNotes: null,
        openIdempotencyKey: input.idempotencyKey ?? null,
        closeIdempotencyKey: null,
        createdAt: now,
        updatedAt: now,
      });
    });
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (isPgUniqueViolation(err)) {
      if (input.idempotencyKey) {
        const existing = await ctx.db
          .select()
          .from(cashSessions)
          .where(eq(cashSessions.openIdempotencyKey, input.idempotencyKey))
          .limit(1);
        if (existing.length > 0) {
          const hydrated = await hydrateCashSessions(ctx, existing);
          return { session: hydrated[0], deduplicated: true };
        }
      }
      throw new AppError(
        409,
        'CASH_SESSION_ALREADY_OPEN',
        'Já existe uma sessão de caixa aberta. Feche o caixa atual antes de abrir outro.'
      );
    }
    throw err;
  }

  const session = await getCashSessionById(ctx, sessionId);
  return { session, deduplicated: false };
}

export async function createCashMovement(
  ctx: DatabaseContext,
  sessionId: string,
  input: {
    movementType: CashMovementType;
    direction?: 'in' | 'out';
    amountCents: number;
    description: string;
    responsible: string;
    category?: string;
    notes?: string | null;
    idempotencyKey?: string | null;
  }
): Promise<{ session: CashSessionDTO; movement: CashMovementDTO; deduplicated: boolean }> {
  if (input.idempotencyKey) {
    const existing = await ctx.db
      .select()
      .from(cashMovements)
      .where(eq(cashMovements.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing.length > 0) {
      const mov = existing[0];
      const session = await getCashSessionById(ctx, mov.cashSessionId);
      const found = session.movements.find((m) => m.id === mov.id) ?? session.movements[0];
      return { session, movement: found, deduplicated: true };
    }
  }

  const resolvedDirection: 'in' | 'out' =
    input.movementType === 'supply'
      ? 'in'
      : input.movementType === 'adjustment'
        ? input.direction === 'in'
          ? 'in'
          : 'out'
        : 'out';

  const movementId = await ctx.db.transaction(async (tx) => {
    const sessRows = await tx
      .select()
      .from(cashSessions)
      .where(eq(cashSessions.id, sessionId))
      .limit(1);

    if (sessRows.length === 0) {
      throw new AppError(404, 'CASH_SESSION_NOT_FOUND', 'Sessão de caixa não encontrada.');
    }

    const sess = sessRows[0];
    if (sess.status !== 'open') {
      throw new AppError(
        409,
        'CASH_SESSION_CLOSED',
        'Não é permitido registrar movimentações em uma sessão de caixa fechada.'
      );
    }

    // Calculate live expected cash balance inside the transaction
    const [existingMovs, sessSales] = await Promise.all([
      tx
        .select()
        .from(cashMovements)
        .where(eq(cashMovements.cashSessionId, sessionId)),
      tx
        .select({ id: sales.id })
        .from(sales)
        .where(
          and(
            eq(sales.cashSessionId, sessionId),
            inArray(sales.status, ['completed', 'partially_returned', 'returned', 'cancelled'])
          )
        ),
    ]);

    const sessSaleIds = sessSales.map((s) => s.id);
    const cashPaymentRows =
      sessSaleIds.length > 0
        ? await tx
            .select({ amountCents: payments.amountCents })
            .from(payments)
            .where(and(inArray(payments.saleId, sessSaleIds), eq(payments.method, 'Dinheiro')))
        : [];

    const cashSalesCents = cashPaymentRows.reduce((acc, r) => acc + r.amountCents, 0);
    let netMovementsCents = 0;
    for (const m of existingMovs) {
      netMovementsCents += m.direction === 'in' ? m.amountCents : -m.amountCents;
    }

    const currentCashAvailableCents =
      sess.openingBalanceCents + cashSalesCents + netMovementsCents;

    if (resolvedDirection === 'out' && input.amountCents > currentCashAvailableCents) {
      throw new AppError(
        409,
        'INSUFFICIENT_CASH_BALANCE',
        `Saldo disponível em dinheiro no caixa (${centsToReais(currentCashAvailableCents).toFixed(2)}) é insuficiente para esta saída.`
      );
    }

    const now = new Date();
    const newMovId = makeId('cmov');

    await tx.insert(cashMovements).values({
      id: newMovId,
      cashSessionId: sessionId,
      movementType: input.movementType,
      direction: resolvedDirection,
      amountCents: input.amountCents,
      description: input.description.trim(),
      responsible: input.responsible.trim(),
      notes: input.notes ?? null,
      occurredAt: now,
      idempotencyKey: input.idempotencyKey ?? null,
      createdAt: now,
    });

    // If paid directly from cash drawer as an operational expense, create linked financial entry (never double-counted)
    if (input.movementType === 'expense') {
      const isoDate = toLocalIsoDate(now);
      await tx.insert(financialEntries).values({
        id: makeId('fin'),
        entryType: 'expense',
        originType: 'cash_movement',
        originId: newMovId,
        category: input.category?.trim() || 'Despesas diversas',
        description: input.description.trim(),
        amountCents: input.amountCents,
        competenceDate: isoDate,
        settlementDate: isoDate,
        paymentMethod: 'Dinheiro',
        status: 'paid',
        notes: input.notes ?? `Despesa paga diretamente pelo caixa (${input.responsible.trim()})`,
        idempotencyKey: null,
        createdAt: now,
        updatedAt: now,
      });
    }

    return newMovId;
  });

  const session = await getCashSessionById(ctx, sessionId);
  const movement = session.movements.find((m) => m.id === movementId) ?? session.movements[0];
  return { session, movement, deduplicated: false };
}

export async function closeCashSession(
  ctx: DatabaseContext,
  sessionId: string,
  input: {
    countedCashCents: number;
    closedBy: string;
    closingNotes?: string | null;
    idempotencyKey?: string | null;
  }
): Promise<{ session: CashSessionDTO; deduplicated: boolean }> {
  if (input.idempotencyKey) {
    const existing = await ctx.db
      .select()
      .from(cashSessions)
      .where(eq(cashSessions.closeIdempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing.length > 0) {
      const hydrated = await hydrateCashSessions(ctx, existing);
      return { session: hydrated[0], deduplicated: true };
    }
  }

  await ctx.db.transaction(async (tx) => {
    const sessRows = await tx
      .select()
      .from(cashSessions)
      .where(eq(cashSessions.id, sessionId))
      .limit(1);

    if (sessRows.length === 0) {
      throw new AppError(404, 'CASH_SESSION_NOT_FOUND', 'Sessão de caixa não encontrada.');
    }

    const sess = sessRows[0];
    if (sess.status === 'closed') {
      throw new AppError(
        409,
        'CASH_SESSION_ALREADY_CLOSED',
        'Esta sessão de caixa já foi fechada e não pode ser alterada ou reaberta.'
      );
    }

    const [movRows, saleRows] = await Promise.all([
      tx
        .select()
        .from(cashMovements)
        .where(eq(cashMovements.cashSessionId, sessionId)),
      tx
        .select({ id: sales.id })
        .from(sales)
        .where(
          and(
            eq(sales.cashSessionId, sessionId),
            inArray(sales.status, ['completed', 'partially_returned', 'returned', 'cancelled'])
          )
        ),
    ]);

    const saleIds = saleRows.map((s) => s.id);
    const paymentRows =
      saleIds.length > 0
        ? await tx
            .select({
              saleId: payments.saleId,
              method: payments.method,
              amountCents: payments.amountCents,
            })
            .from(payments)
            .where(inArray(payments.saleId, saleIds))
        : [];

    const rec = buildReconciliationByMethod(paymentRows);

    let suppliesCents = 0;
    let bleedsCents = 0;
    let cashExpensesCents = 0;
    let withdrawalsCents = 0;
    let refundsCents = 0;
    let adjustmentsCents = 0;

    for (const m of movRows) {
      if (m.movementType === 'supply') suppliesCents += m.amountCents;
      else if (m.movementType === 'bleed') bleedsCents += m.amountCents;
      else if (m.movementType === 'expense') cashExpensesCents += m.amountCents;
      else if (m.movementType === 'withdrawal') withdrawalsCents += m.amountCents;
      else if (m.movementType === 'refund') refundsCents += m.amountCents;
      else if (m.movementType === 'adjustment') {
        adjustmentsCents += m.direction === 'in' ? m.amountCents : -m.amountCents;
      }
    }

    const expectedCashCents =
      sess.openingBalanceCents +
      rec.cashSalesCents +
      suppliesCents -
      bleedsCents -
      cashExpensesCents -
      withdrawalsCents -
      refundsCents +
      adjustmentsCents;

    const differenceCents = input.countedCashCents - expectedCashCents;
    const now = new Date();

    await tx
      .update(cashSessions)
      .set({
        status: 'closed',
        closedAt: now,
        closedBy: input.closedBy.trim(),
        expectedCashCents,
        countedCashCents: input.countedCashCents,
        differenceCents,
        cashSalesCents: rec.cashSalesCents,
        pixSalesCents: rec.pixSalesCents,
        debitSalesCents: rec.debitSalesCents,
        creditSalesCents: rec.creditSalesCents,
        suppliesCents,
        bleedsCents,
        cashExpensesCents,
        withdrawalsCents,
        adjustmentsCents,
        closingNotes: input.closingNotes ?? null,
        closeIdempotencyKey: input.idempotencyKey ?? null,
        updatedAt: now,
      })
      .where(eq(cashSessions.id, sessionId));
  });

  const session = await getCashSessionById(ctx, sessionId);
  return { session, deduplicated: false };
}

export async function listCashMovements(
  ctx: DatabaseContext,
  options: { cashSessionId?: string; movementType?: string; limit?: number } = {}
): Promise<(CashMovementDTO & { sessionStatus: string })[]> {
  const conditions = [];
  if (options.cashSessionId) {
    conditions.push(eq(cashMovements.cashSessionId, options.cashSessionId));
  }
  if (options.movementType && options.movementType !== 'all') {
    conditions.push(eq(cashMovements.movementType, options.movementType));
  }

  const rows = await ctx.db
    .select({
      movement: cashMovements,
      sessionStatus: cashSessions.status,
    })
    .from(cashMovements)
    .leftJoin(cashSessions, eq(cashMovements.cashSessionId, cashSessions.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(cashMovements.occurredAt), desc(cashMovements.createdAt))
    .limit(options.limit ?? 200);

  return rows.map(({ movement, sessionStatus }) => ({
    id: movement.id,
    cashSessionId: movement.cashSessionId,
    movementType: movement.movementType,
    direction: movement.direction,
    amountCents: movement.amountCents,
    amount: centsToReais(movement.amountCents),
    description: movement.description,
    responsible: movement.responsible,
    notes: movement.notes ?? '',
    occurredAt: movement.occurredAt.toISOString(),
    createdAt: movement.createdAt.toISOString(),
    sessionStatus: sessionStatus ?? 'unknown',
  }));
}

export async function getPaymentReconciliation(
  ctx: DatabaseContext,
  options: {
    cashSessionId?: string;
    preset?: string;
    startDate?: string;
    endDate?: string;
    referenceDate?: string;
  } = {}
): Promise<PaymentReconciliationDTO> {
  let startDate: string | null = null;
  let endDate: string | null = null;

  let saleRows: { id: string; soldAt: Date }[];
  if (options.cashSessionId) {
    saleRows = await ctx.db
      .select({ id: sales.id, soldAt: sales.soldAt })
      .from(sales)
      .where(
        and(
          eq(sales.cashSessionId, options.cashSessionId),
          inArray(sales.status, ['completed', 'partially_returned', 'returned'])
        )
      );
  } else {
    const range = resolveDateRange({
      preset: options.preset ?? 'today',
      startDate: options.startDate,
      endDate: options.endDate,
      referenceDate: options.referenceDate,
    });
    startDate = range.startDate;
    endDate = range.endDate;

    const allCompleted = await ctx.db
      .select({ id: sales.id, soldAt: sales.soldAt })
      .from(sales)
      .where(inArray(sales.status, ['completed', 'partially_returned', 'returned']));

    saleRows = allCompleted.filter((s) => {
      const iso = toLocalIsoDate(s.soldAt);
      return iso >= range.startDate && iso <= range.endDate;
    });
  }

  const saleIds = saleRows.map((s) => s.id);
  const paymentRows =
    saleIds.length > 0
      ? await ctx.db
          .select({
            saleId: payments.saleId,
            method: payments.method,
            amountCents: payments.amountCents,
          })
          .from(payments)
          .where(inArray(payments.saleId, saleIds))
      : [];

  const rec = buildReconciliationByMethod(paymentRows);
  const averageTicketCents =
    rec.salesCount > 0 ? Math.round(rec.totalSoldCents / rec.salesCount) : 0;

  return {
    cashSessionId: options.cashSessionId ?? null,
    startDate,
    endDate,
    salesCount: rec.salesCount,
    averageTicketCents,
    averageTicket: centsToReais(averageTicketCents),
    totalSoldCents: rec.totalSoldCents,
    totalSold: centsToReais(rec.totalSoldCents),
    totalReceivedImmediatelyCents: rec.totalReceivedImmediatelyCents,
    totalReceivedImmediately: centsToReais(rec.totalReceivedImmediatelyCents),
    totalPendingSettlementCents: rec.totalPendingSettlementCents,
    totalPendingSettlement: centsToReais(rec.totalPendingSettlementCents),
    byMethod: rec.byMethod,
  };
}
