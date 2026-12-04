import { and, desc, eq, inArray } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import {
  accountsPayable,
  cashMovements,
  financialEntries,
  payablePayments,
  payments,
  saleCancellations,
  saleReturns,
  sales,
  suppliers,
} from '../db/schema';
import { AppError } from '../utils/errors';
import { centsToReais } from '../utils/money';
import { makeId } from './categories.service';
import { isPgUniqueViolation, resolveDateRange, toLocalIsoDate } from './cash.service';
import { resolveEffectivePayableStatus } from './payables.service';

export interface FinancialEntryDTO {
  id: string;
  entryType: 'revenue' | 'expense' | string;
  originType: 'manual' | 'cash_movement' | 'adjustment' | string;
  originId: string | null;
  category: string;
  description: string;
  amountCents: number;
  amount: number;
  competenceDate: string;
  settlementDate: string | null;
  paymentMethod: string | null;
  status: 'pending' | 'paid' | 'cancelled' | string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface IntegratedRevenueItemDTO {
  id: string;
  source: 'sale' | 'manual';
  category: string;
  description: string;
  amountCents: number;
  amount: number;
  competenceDate: string;
  settlementDate: string | null;
  paymentMethod: string | null;
  status: 'paid' | 'pending' | 'pending_settlement' | 'cancelled' | string;
  notes: string;
  editable: boolean;
}

export interface IntegratedExpenseItemDTO {
  id: string;
  source: 'manual' | 'cash_movement' | 'account_payable';
  category: string;
  description: string;
  supplierName: string | null;
  amountCents: number;
  amount: number;
  paidAmountCents: number;
  paidAmount: number;
  competenceDate: string;
  settlementDate: string | null;
  paymentMethod: string | null;
  status: 'pending' | 'partial' | 'paid' | 'overdue' | 'cancelled' | string;
  notes: string;
  editable: boolean;
}

export interface CashFlowDailySeriesItemDTO {
  date: string;
  inflowsCents: number;
  inflows: number;
  outflowsCents: number;
  outflows: number;
  netCents: number;
  net: number;
  runningBalanceCents: number;
  runningBalance: number;
}

export interface CashFlowReportDTO {
  preset: string;
  startDate: string;
  endDate: string;
  cashBasis: {
    initialBalanceCents: number;
    initialBalance: number;
    totalInflowsCents: number;
    totalInflows: number;
    totalOutflowsCents: number;
    totalOutflows: number;
    finalBalanceCents: number;
    finalBalance: number;
    receivedRevenuesCents: number;
    receivedRevenues: number;
    receivedSalesImmediateCents: number;
    receivedSalesImmediate: number;
    receivedOtherRevenuesCents: number;
    receivedOtherRevenues: number;
    paidExpensesCents: number;
    paidExpenses: number;
    paidOperationalExpensesCents: number;
    paidOperationalExpenses: number;
    paidSuppliersCents: number;
    paidSuppliers: number;
    transfersAndAdjustmentsInCents: number;
    transfersAndAdjustmentsIn: number;
    transfersAndAdjustmentsOutCents: number;
    transfersAndAdjustmentsOut: number;
    netTransfersAndAdjustmentsCents: number;
    netTransfersAndAdjustments: number;
    creditSalesPendingCents: number;
    creditSalesPending: number;
  };
  accrualBasis: {
    revenuesCents: number;
    revenues: number;
    salesRevenuesCents: number;
    salesRevenues: number;
    otherRevenuesCents: number;
    otherRevenues: number;
    operationalExpensesCents: number;
    operationalExpenses: number;
    pendingOperationalExpensesCents: number;
    pendingOperationalExpenses: number;
    openPayablesDueInPeriodCents: number;
    openPayablesDueInPeriod: number;
    accrualOperatingNetBeforeCogsCents: number;
    accrualOperatingNetBeforeCogs: number;
  };
  dailySeries: CashFlowDailySeriesItemDTO[];
}

function mapFinancialEntry(row: typeof financialEntries.$inferSelect): FinancialEntryDTO {
  return {
    id: row.id,
    entryType: row.entryType,
    originType: row.originType,
    originId: row.originId,
    category: row.category,
    description: row.description,
    amountCents: row.amountCents,
    amount: centsToReais(row.amountCents),
    competenceDate: row.competenceDate,
    settlementDate: row.settlementDate,
    paymentMethod: row.paymentMethod,
    status: row.status,
    notes: row.notes ?? '',
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function createFinancialEntry(
  ctx: DatabaseContext,
  input: {
    id?: string;
    entryType: 'revenue' | 'expense';
    category: string;
    description: string;
    amountCents: number;
    competenceDate: string;
    settlementDate?: string | null;
    paymentMethod?: string | null;
    status: 'pending' | 'paid';
    notes?: string | null;
    idempotencyKey?: string | null;
  }
): Promise<{ entry: FinancialEntryDTO; deduplicated: boolean }> {
  if (input.idempotencyKey) {
    const existing = await ctx.db
      .select()
      .from(financialEntries)
      .where(eq(financialEntries.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing.length > 0) {
      return { entry: mapFinancialEntry(existing[0]), deduplicated: true };
    }
  }

  const now = new Date();
  const id = input.id ?? makeId('fin');
  const settlementDate =
    input.status === 'paid' ? input.settlementDate ?? input.competenceDate : input.settlementDate ?? null;

  try {
    const inserted = await ctx.db
      .insert(financialEntries)
      .values({
        id,
        entryType: input.entryType,
        originType: 'manual',
        originId: null,
        category: input.category.trim(),
        description: input.description.trim(),
        amountCents: input.amountCents,
        competenceDate: input.competenceDate,
        settlementDate,
        paymentMethod: input.paymentMethod ?? null,
        status: input.status,
        notes: input.notes ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return { entry: mapFinancialEntry(inserted[0]), deduplicated: false };
  } catch (err) {
    if (isPgUniqueViolation(err) && input.idempotencyKey) {
      const existing = await ctx.db
        .select()
        .from(financialEntries)
        .where(eq(financialEntries.idempotencyKey, input.idempotencyKey))
        .limit(1);
      if (existing.length > 0) {
        return { entry: mapFinancialEntry(existing[0]), deduplicated: true };
      }
    }
    throw err;
  }
}

export async function updateFinancialEntry(
  ctx: DatabaseContext,
  id: string,
  input: {
    category?: string;
    description?: string;
    amountCents?: number;
    competenceDate?: string;
    settlementDate?: string | null;
    paymentMethod?: string | null;
    status?: 'pending' | 'paid' | 'cancelled';
    notes?: string | null;
  }
): Promise<FinancialEntryDTO> {
  const existingRows = await ctx.db
    .select()
    .from(financialEntries)
    .where(eq(financialEntries.id, id))
    .limit(1);

  if (existingRows.length === 0) {
    throw new AppError(404, 'FINANCIAL_ENTRY_NOT_FOUND', 'Lançamento financeiro não encontrado.');
  }

  const current = existingRows[0];
  if (current.originType === 'cash_movement') {
    throw new AppError(
      409,
      'CASH_ORIGIN_ENTRY_LOCKED',
      'Lançamentos gerados diretamente pelo caixa não podem ser editados aqui.'
    );
  }

  const nextStatus = input.status ?? current.status;
  let nextSettlementDate =
    input.settlementDate !== undefined ? input.settlementDate : current.settlementDate;

  if (nextStatus === 'paid' && !nextSettlementDate) {
    nextSettlementDate = toLocalIsoDate(new Date());
  } else if (nextStatus === 'pending') {
    nextSettlementDate = null;
  }

  const updated = await ctx.db
    .update(financialEntries)
    .set({
      category: input.category !== undefined ? input.category.trim() : current.category,
      description: input.description !== undefined ? input.description.trim() : current.description,
      amountCents: input.amountCents ?? current.amountCents,
      competenceDate: input.competenceDate ?? current.competenceDate,
      settlementDate: nextSettlementDate,
      paymentMethod: input.paymentMethod !== undefined ? input.paymentMethod : current.paymentMethod,
      status: nextStatus,
      notes: input.notes !== undefined ? input.notes : current.notes,
      updatedAt: new Date(),
    })
    .where(eq(financialEntries.id, id))
    .returning();

  return mapFinancialEntry(updated[0]);
}

export async function listFinancialEntries(
  ctx: DatabaseContext,
  options: {
    entryType?: 'revenue' | 'expense';
    status?: string;
    category?: string;
    preset?: string;
    startDate?: string;
    endDate?: string;
  } = {}
): Promise<FinancialEntryDTO[]> {
  const conditions = [];
  if (options.entryType) {
    conditions.push(eq(financialEntries.entryType, options.entryType));
  }
  if (options.status && options.status !== 'all') {
    conditions.push(eq(financialEntries.status, options.status));
  }

  const rows = await ctx.db
    .select()
    .from(financialEntries)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(financialEntries.competenceDate), desc(financialEntries.createdAt));

  let mapped = rows.map(mapFinancialEntry);

  if (options.category && options.category !== 'Todas') {
    mapped = mapped.filter((e) => e.category === options.category);
  }

  if (options.preset || (options.startDate && options.endDate)) {
    const range = resolveDateRange({
      preset: options.preset,
      startDate: options.startDate,
      endDate: options.endDate,
    });
    mapped = mapped.filter(
      (e) => e.competenceDate >= range.startDate && e.competenceDate <= range.endDate
    );
  }

  return mapped;
}

export async function listIntegratedRevenues(
  ctx: DatabaseContext,
  options: {
    preset?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
  } = {}
): Promise<{
  range: { preset: string; startDate: string; endDate: string };
  summary: {
    totalSoldAndOtherCents: number;
    totalSoldAndOther: number;
    salesCents: number;
    sales: number;
    manualPaidCents: number;
    manualPaid: number;
    manualPendingCents: number;
    manualPending: number;
    creditPendingSettlementCents: number;
    creditPendingSettlement: number;
  };
  items: IntegratedRevenueItemDTO[];
}> {
  const range = resolveDateRange({
    preset: options.preset ?? 'thisMonth',
    startDate: options.startDate,
    endDate: options.endDate,
  });

  const [saleRows, entryRows] = await Promise.all([
    ctx.db
      .select()
      .from(sales)
      .where(inArray(sales.status, ['completed', 'partially_returned', 'returned']))
      .orderBy(desc(sales.soldAt)),
    ctx.db
      .select()
      .from(financialEntries)
      .where(eq(financialEntries.entryType, 'revenue'))
      .orderBy(desc(financialEntries.competenceDate), desc(financialEntries.createdAt)),
  ]);

  const items: IntegratedRevenueItemDTO[] = [];
  let salesCents = 0;
  let manualPaidCents = 0;
  let manualPendingCents = 0;
  let creditPendingSettlementCents = 0;

  for (const s of saleRows) {
    const compDate = toLocalIsoDate(s.soldAt);
    if (compDate < range.startDate || compDate > range.endDate) continue;

    const netSaleCents = Math.max(0, s.totalCents - s.returnedCents);
    const isCredit = s.paymentMethod === 'Cartão Crédito';
    salesCents += netSaleCents;
    if (isCredit) creditPendingSettlementCents += netSaleCents;

    items.push({
      id: s.id,
      source: 'sale',
      category: 'Venda PDV',
      description: `Venda ${s.saleNumber ? `#${s.saleNumber}` : s.id}`,
      amountCents: netSaleCents,
      amount: centsToReais(netSaleCents),
      competenceDate: compDate,
      settlementDate: isCredit ? null : compDate,
      paymentMethod: s.paymentMethod,
      status: isCredit ? 'pending_settlement' : 'paid',
      notes: s.cashSessionId ? `Caixa: ${s.cashSessionId}` : 'Sem sessão de caixa vinculada',
      editable: false,
    });
  }

  for (const e of entryRows) {
    if (e.competenceDate < range.startDate || e.competenceDate > range.endDate) continue;

    if (e.status === 'paid') manualPaidCents += e.amountCents;
    else if (e.status === 'pending') manualPendingCents += e.amountCents;

    items.push({
      id: e.id,
      source: 'manual',
      category: e.category,
      description: e.description,
      amountCents: e.amountCents,
      amount: centsToReais(e.amountCents),
      competenceDate: e.competenceDate,
      settlementDate: e.settlementDate,
      paymentMethod: e.paymentMethod,
      status: e.status,
      notes: e.notes ?? '',
      editable: true,
    });
  }

  let filtered = items.sort((a, b) => b.competenceDate.localeCompare(a.competenceDate));
  if (options.search && options.search.trim().length > 0) {
    const q = options.search.trim().toLowerCase();
    filtered = filtered.filter(
      (item) =>
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.paymentMethod ?? '').toLowerCase().includes(q)
    );
  }

  const totalSoldAndOtherCents = salesCents + manualPaidCents + manualPendingCents;

  return {
    range,
    summary: {
      totalSoldAndOtherCents,
      totalSoldAndOther: centsToReais(totalSoldAndOtherCents),
      salesCents,
      sales: centsToReais(salesCents),
      manualPaidCents,
      manualPaid: centsToReais(manualPaidCents),
      manualPendingCents,
      manualPending: centsToReais(manualPendingCents),
      creditPendingSettlementCents,
      creditPendingSettlement: centsToReais(creditPendingSettlementCents),
    },
    items: filtered,
  };
}

export async function listIntegratedExpenses(
  ctx: DatabaseContext,
  options: {
    preset?: string;
    startDate?: string;
    endDate?: string;
    category?: string;
    status?: string;
    search?: string;
  } = {}
): Promise<{
  range: { preset: string; startDate: string; endDate: string };
  summary: {
    operationalTotalCents: number;
    operationalTotal: number;
    operationalPaidCents: number;
    operationalPaid: number;
    operationalPendingCents: number;
    operationalPending: number;
    suppliersOpenCents: number;
    suppliersOpen: number;
    suppliersPaidCents: number;
    suppliersPaid: number;
  };
  items: IntegratedExpenseItemDTO[];
}> {
  const range = resolveDateRange({
    preset: options.preset ?? 'thisMonth',
    startDate: options.startDate,
    endDate: options.endDate,
  });
  const todayIso = toLocalIsoDate(new Date());

  const [entryRows, payableRows, payablePayRows] = await Promise.all([
    ctx.db
      .select()
      .from(financialEntries)
      .where(eq(financialEntries.entryType, 'expense'))
      .orderBy(desc(financialEntries.competenceDate), desc(financialEntries.createdAt)),
    ctx.db
      .select({
        payable: accountsPayable,
        supplierName: suppliers.name,
      })
      .from(accountsPayable)
      .leftJoin(suppliers, eq(accountsPayable.supplierId, suppliers.id)),
    ctx.db
      .select()
      .from(payablePayments)
      .where(eq(payablePayments.entryType, 'payment')),
  ]);

  let operationalTotalCents = 0;
  let operationalPaidCents = 0;
  let operationalPendingCents = 0;
  let suppliersOpenCents = 0;
  let suppliersPaidCents = 0;

  const items: IntegratedExpenseItemDTO[] = [];

  for (const e of entryRows) {
    if (e.competenceDate < range.startDate || e.competenceDate > range.endDate) continue;
    if (e.status !== 'cancelled') {
      operationalTotalCents += e.amountCents;
      if (e.status === 'paid') operationalPaidCents += e.amountCents;
      if (e.status === 'pending') operationalPendingCents += e.amountCents;
    }

    items.push({
      id: e.id,
      source: e.originType === 'cash_movement' ? 'cash_movement' : 'manual',
      category: e.category,
      description: e.description,
      supplierName: null,
      amountCents: e.amountCents,
      amount: centsToReais(e.amountCents),
      paidAmountCents: e.status === 'paid' ? e.amountCents : 0,
      paidAmount: centsToReais(e.status === 'paid' ? e.amountCents : 0),
      competenceDate: e.competenceDate,
      settlementDate: e.settlementDate,
      paymentMethod: e.paymentMethod,
      status: e.status,
      notes: e.notes ?? '',
      editable: e.originType === 'manual',
    });
  }

  for (const { payable, supplierName } of payableRows) {
    if (payable.dueDate < range.startDate || payable.dueDate > range.endDate) continue;
    const { effectiveStatus, remainingCents } = resolveEffectivePayableStatus(payable, todayIso);
    if (effectiveStatus !== 'cancelled') {
      suppliersOpenCents += remainingCents;
    }

    items.push({
      id: payable.id,
      source: 'account_payable',
      category: 'Fornecedores',
      description: payable.description,
      supplierName: supplierName ?? 'Fornecedor',
      amountCents: payable.originalAmountCents,
      amount: centsToReais(payable.originalAmountCents),
      paidAmountCents: payable.paidAmountCents,
      paidAmount: centsToReais(payable.paidAmountCents),
      competenceDate: payable.dueDate,
      settlementDate: payable.paidAt ? toLocalIsoDate(payable.paidAt) : null,
      paymentMethod: null,
      status: effectiveStatus,
      notes: payable.notes ?? 'Integrado de Contas a Pagar',
      editable: false,
    });
  }

  for (const pp of payablePayRows) {
    const payDate = toLocalIsoDate(pp.paymentDate);
    if (payDate >= range.startDate && payDate <= range.endDate) {
      suppliersPaidCents += pp.amountCents;
    }
  }

  let filtered = items.sort((a, b) => b.competenceDate.localeCompare(a.competenceDate));
  if (options.category && options.category !== 'Todas') {
    filtered = filtered.filter((item) => item.category === options.category);
  }
  if (options.status && options.status !== 'all') {
    filtered = filtered.filter((item) => item.status === options.status);
  }
  if (options.search && options.search.trim().length > 0) {
    const q = options.search.trim().toLowerCase();
    filtered = filtered.filter(
      (item) =>
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.supplierName ?? '').toLowerCase().includes(q)
    );
  }

  return {
    range,
    summary: {
      operationalTotalCents,
      operationalTotal: centsToReais(operationalTotalCents),
      operationalPaidCents,
      operationalPaid: centsToReais(operationalPaidCents),
      operationalPendingCents,
      operationalPending: centsToReais(operationalPendingCents),
      suppliersOpenCents,
      suppliersOpen: centsToReais(suppliersOpenCents),
      suppliersPaidCents,
      suppliersPaid: centsToReais(suppliersPaidCents),
    },
    items: filtered,
  };
}

export async function getCashFlowReport(
  ctx: DatabaseContext,
  options: {
    preset?: string;
    startDate?: string;
    endDate?: string;
    referenceDate?: string;
  } = {}
): Promise<CashFlowReportDTO> {
  const range = resolveDateRange({
    preset: options.preset ?? 'thisMonth',
    startDate: options.startDate,
    endDate: options.endDate,
    referenceDate: options.referenceDate,
  });
  const todayIso = toLocalIsoDate(new Date());

  const [
    saleRows,
    paymentRows,
    entryRows,
    payableRows,
    payablePayRows,
    cashMovRows,
    saleReturnRows,
    saleCancelRows,
  ] = await Promise.all([
    ctx.db
      .select({
        id: sales.id,
        soldAt: sales.soldAt,
        totalCents: sales.totalCents,
        returnedCents: sales.returnedCents,
        status: sales.status,
      })
      .from(sales),
    ctx.db
      .select({
        saleId: payments.saleId,
        method: payments.method,
        amountCents: payments.amountCents,
        paidAt: payments.paidAt,
      })
      .from(payments),
    ctx.db.select().from(financialEntries),
    ctx.db.select().from(accountsPayable),
    ctx.db
      .select()
      .from(payablePayments)
      .where(eq(payablePayments.entryType, 'payment')),
    ctx.db.select().from(cashMovements),
    ctx.db.select().from(saleReturns),
    ctx.db.select().from(saleCancellations),
  ]);

  const validSaleIds = new Set(saleRows.map((s) => s.id));
  const saleDateMap = new Map<string, string>();
  for (const s of saleRows) {
    saleDateMap.set(s.id, toLocalIsoDate(s.soldAt));
  }

  // Track daily inflows and outflows for the selected range
  const dailyMap = new Map<string, { inflowsCents: number; outflowsCents: number }>();
  const addDailyInflow = (date: string, cents: number) => {
    const cur = dailyMap.get(date) ?? { inflowsCents: 0, outflowsCents: 0 };
    cur.inflowsCents += cents;
    dailyMap.set(date, cur);
  };
  const addDailyOutflow = (date: string, cents: number) => {
    const cur = dailyMap.get(date) ?? { inflowsCents: 0, outflowsCents: 0 };
    cur.outflowsCents += cents;
    dailyMap.set(date, cur);
  };

  let initialBalanceCents = 0;

  // Cash basis metrics in range
  let receivedSalesImmediateCents = 0;
  let receivedOtherRevenuesCents = 0;
  let paidOperationalExpensesCents = 0;
  let paidSuppliersCents = 0;
  let transfersAndAdjustmentsInCents = 0;
  let transfersAndAdjustmentsOutCents = 0;
  let creditSalesPendingCents = 0;

  // Accrual basis metrics in range
  let accrualSalesRevenuesCents = 0;
  let accrualOtherRevenuesCents = 0;
  let accrualOperationalExpensesCents = 0;
  let accrualPendingOperationalExpensesCents = 0;
  let openPayablesDueInPeriodCents = 0;

  // 1. Sales (Accrual = non-cancelled sales net of returns; Cash = Dinheiro/Pix/Débito settled immediately, Crédito pending; Crediário/Crédito Cliente/Troca settled separately)
  for (const s of saleRows) {
    if (s.status === 'cancelled') continue;
    const iso = toLocalIsoDate(s.soldAt);
    if (iso >= range.startDate && iso <= range.endDate) {
      accrualSalesRevenuesCents += Math.max(0, s.totalCents - s.returnedCents);
    }
  }

  for (const pay of paymentRows) {
    if (!validSaleIds.has(pay.saleId)) continue;
    if (pay.method === 'Crediário' || pay.method === 'Crédito Cliente' || pay.method === 'Troca') {
      continue;
    }
    const iso = saleDateMap.get(pay.saleId) ?? toLocalIsoDate(pay.paidAt);

    if (pay.method === 'Cartão Crédito') {
      if (iso >= range.startDate && iso <= range.endDate) {
        creditSalesPendingCents += pay.amountCents;
      }
      continue;
    }

    if (iso < range.startDate) {
      initialBalanceCents += pay.amountCents;
    } else if (iso <= range.endDate) {
      receivedSalesImmediateCents += pay.amountCents;
      addDailyInflow(iso, pay.amountCents);
    }
  }

  // Subtract post-sale cash/pix/debit refunds cleanly without double-counting
  for (const sr of saleReturnRows) {
    if (sr.refundAmountCents <= 0) continue;
    const iso = toLocalIsoDate(sr.createdAt);
    if (sr.refundMethod === 'credit_reversal') {
      if (iso >= range.startDate && iso <= range.endDate) {
        creditSalesPendingCents = Math.max(0, creditSalesPendingCents - sr.refundAmountCents);
      }
      continue;
    }
    if (sr.refundMethod === 'cash' || sr.refundMethod === 'pix' || sr.refundMethod === 'debit') {
      if (iso < range.startDate) {
        initialBalanceCents -= sr.refundAmountCents;
      } else if (iso <= range.endDate) {
        receivedSalesImmediateCents -= sr.refundAmountCents;
        addDailyOutflow(iso, sr.refundAmountCents);
      }
    }
  }

  for (const sc of saleCancelRows) {
    if (sc.refundAmountCents <= 0) continue;
    const iso = toLocalIsoDate(sc.createdAt);
    if (sc.refundMethod === 'credit_reversal') {
      if (iso >= range.startDate && iso <= range.endDate) {
        creditSalesPendingCents = Math.max(0, creditSalesPendingCents - sc.refundAmountCents);
      }
      continue;
    }
    if (sc.refundMethod === 'cash' || sc.refundMethod === 'pix' || sc.refundMethod === 'debit') {
      if (iso < range.startDate) {
        initialBalanceCents -= sc.refundAmountCents;
      } else if (iso <= range.endDate) {
        receivedSalesImmediateCents -= sc.refundAmountCents;
        addDailyOutflow(iso, sc.refundAmountCents);
      }
    }
  }

  // 2. Financial entries (manual revenues/expenses + linked cash_movement expenses + receivable payments)
  for (const entry of entryRows) {
    if (entry.status === 'cancelled') continue;

    if (entry.entryType === 'revenue') {
      // customer_receivable_payment settles crediário cash without inflating accrual revenue (which was counted at sale time)
      if (
        entry.originType !== 'customer_receivable_payment' &&
        entry.competenceDate >= range.startDate &&
        entry.competenceDate <= range.endDate
      ) {
        accrualOtherRevenuesCents += entry.amountCents;
      }
      if (entry.status === 'paid' && entry.settlementDate) {
        if (entry.settlementDate < range.startDate) {
          initialBalanceCents += entry.amountCents;
        } else if (entry.settlementDate <= range.endDate) {
          receivedOtherRevenuesCents += entry.amountCents;
          addDailyInflow(entry.settlementDate, entry.amountCents);
        }
      }
    } else if (entry.entryType === 'expense') {
      if (entry.competenceDate >= range.startDate && entry.competenceDate <= range.endDate) {
        accrualOperationalExpensesCents += entry.amountCents;
        if (entry.status === 'pending') {
          accrualPendingOperationalExpensesCents += entry.amountCents;
        }
      }
      if (entry.status === 'paid' && entry.settlementDate) {
        if (entry.settlementDate < range.startDate) {
          initialBalanceCents -= entry.amountCents;
        } else if (entry.settlementDate <= range.endDate) {
          paidOperationalExpensesCents += entry.amountCents;
          addDailyOutflow(entry.settlementDate, entry.amountCents);
        }
      }
    }
  }

  // 3. Supplier payments (Cash basis from payable_payments entryType = 'payment'; NEVER double-count return credits)
  for (const pp of payablePayRows) {
    const iso = toLocalIsoDate(pp.paymentDate);
    if (iso < range.startDate) {
      initialBalanceCents -= pp.amountCents;
    } else if (iso <= range.endDate) {
      paidSuppliersCents += pp.amountCents;
      addDailyOutflow(iso, pp.amountCents);
    }
  }

  // Open payables due in period (for accrual obligation visibility)
  for (const ap of payableRows) {
    if (ap.dueDate >= range.startDate && ap.dueDate <= range.endDate) {
      const { effectiveStatus, remainingCents } = resolveEffectivePayableStatus(ap, todayIso);
      if (effectiveStatus !== 'cancelled') {
        openPayablesDueInPeriodCents += remainingCents;
      }
    }
  }

  // 4. Cash register transfers/adjustments (supply, bleed, withdrawal, adjustment)
  // Skip 'expense' (already in financial_entries) and 'refund' (already handled above via saleReturns/saleCancellations)
  for (const cm of cashMovRows) {
    if (cm.movementType === 'expense' || cm.movementType === 'refund') continue;
    const iso = toLocalIsoDate(cm.occurredAt);
    if (iso < range.startDate) {
      initialBalanceCents += cm.direction === 'in' ? cm.amountCents : -cm.amountCents;
    } else if (iso <= range.endDate) {
      if (cm.direction === 'in') {
        transfersAndAdjustmentsInCents += cm.amountCents;
        addDailyInflow(iso, cm.amountCents);
      } else {
        transfersAndAdjustmentsOutCents += cm.amountCents;
        addDailyOutflow(iso, cm.amountCents);
      }
    }
  }

  const receivedRevenuesCents = receivedSalesImmediateCents + receivedOtherRevenuesCents;
  const paidExpensesCents = paidOperationalExpensesCents + paidSuppliersCents;
  const totalInflowsCents = receivedRevenuesCents + transfersAndAdjustmentsInCents;
  const totalOutflowsCents = paidExpensesCents + transfersAndAdjustmentsOutCents;
  const finalBalanceCents = initialBalanceCents + totalInflowsCents - totalOutflowsCents;
  const netTransfersAndAdjustmentsCents =
    transfersAndAdjustmentsInCents - transfersAndAdjustmentsOutCents;

  const accrualRevenuesCents = accrualSalesRevenuesCents + accrualOtherRevenuesCents;
  const accrualOperatingNetBeforeCogsCents =
    accrualRevenuesCents - accrualOperationalExpensesCents;

  // Build ordered daily series across all active dates in range
  const sortedDates = Array.from(dailyMap.keys()).sort((a, b) => a.localeCompare(b));
  let running = initialBalanceCents;
  const dailySeries: CashFlowDailySeriesItemDTO[] = sortedDates.map((date) => {
    const item = dailyMap.get(date)!;
    const netCents = item.inflowsCents - item.outflowsCents;
    running += netCents;
    return {
      date,
      inflowsCents: item.inflowsCents,
      inflows: centsToReais(item.inflowsCents),
      outflowsCents: item.outflowsCents,
      outflows: centsToReais(item.outflowsCents),
      netCents,
      net: centsToReais(netCents),
      runningBalanceCents: running,
      runningBalance: centsToReais(running),
    };
  });

  return {
    preset: range.preset,
    startDate: range.startDate,
    endDate: range.endDate,
    cashBasis: {
      initialBalanceCents,
      initialBalance: centsToReais(initialBalanceCents),
      totalInflowsCents,
      totalInflows: centsToReais(totalInflowsCents),
      totalOutflowsCents,
      totalOutflows: centsToReais(totalOutflowsCents),
      finalBalanceCents,
      finalBalance: centsToReais(finalBalanceCents),
      receivedRevenuesCents,
      receivedRevenues: centsToReais(receivedRevenuesCents),
      receivedSalesImmediateCents,
      receivedSalesImmediate: centsToReais(receivedSalesImmediateCents),
      receivedOtherRevenuesCents,
      receivedOtherRevenues: centsToReais(receivedOtherRevenuesCents),
      paidExpensesCents,
      paidExpenses: centsToReais(paidExpensesCents),
      paidOperationalExpensesCents,
      paidOperationalExpenses: centsToReais(paidOperationalExpensesCents),
      paidSuppliersCents,
      paidSuppliers: centsToReais(paidSuppliersCents),
      transfersAndAdjustmentsInCents,
      transfersAndAdjustmentsIn: centsToReais(transfersAndAdjustmentsInCents),
      transfersAndAdjustmentsOutCents,
      transfersAndAdjustmentsOut: centsToReais(transfersAndAdjustmentsOutCents),
      netTransfersAndAdjustmentsCents,
      netTransfersAndAdjustments: centsToReais(netTransfersAndAdjustmentsCents),
      creditSalesPendingCents,
      creditSalesPending: centsToReais(creditSalesPendingCents),
    },
    accrualBasis: {
      revenuesCents: accrualRevenuesCents,
      revenues: centsToReais(accrualRevenuesCents),
      salesRevenuesCents: accrualSalesRevenuesCents,
      salesRevenues: centsToReais(accrualSalesRevenuesCents),
      otherRevenuesCents: accrualOtherRevenuesCents,
      otherRevenues: centsToReais(accrualOtherRevenuesCents),
      operationalExpensesCents: accrualOperationalExpensesCents,
      operationalExpenses: centsToReais(accrualOperationalExpensesCents),
      pendingOperationalExpensesCents: accrualPendingOperationalExpensesCents,
      pendingOperationalExpenses: centsToReais(accrualPendingOperationalExpensesCents),
      openPayablesDueInPeriodCents,
      openPayablesDueInPeriod: centsToReais(openPayablesDueInPeriodCents),
      accrualOperatingNetBeforeCogsCents,
      accrualOperatingNetBeforeCogs: centsToReais(accrualOperatingNetBeforeCogsCents),
    },
    dailySeries,
  };
}
