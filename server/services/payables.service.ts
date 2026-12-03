import { and, asc, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import { accountsPayable, payablePayments, suppliers } from '../db/schema';
import { AppError } from '../utils/errors';
import { centsToReais } from '../utils/money';
import { makeId } from './categories.service';

export type EffectivePayableStatus =
  | 'pending'
  | 'partial'
  | 'paid'
  | 'overdue'
  | 'cancelled';

export interface PayablePaymentDTO {
  id: string;
  payableId: string;
  paymentDate: string;
  method: string;
  amountCents: number;
  amount: number;
  entryType: string;
  referenceType: string | null;
  referenceId: string | null;
  note: string | null;
  createdAt: string;
}

export interface AccountPayableDTO {
  id: string;
  purchaseId: string | null;
  supplierId: string;
  supplierName: string;
  installmentNumber: number;
  totalInstallments: number;
  description: string;
  documentNumber: string;
  dueDate: string;
  originalAmountCents: number;
  originalAmount: number;
  creditedAmountCents: number;
  creditedAmount: number;
  paidAmountCents: number;
  paidAmount: number;
  remainingAmountCents: number;
  remainingAmount: number;
  status: string;
  effectiveStatus: EffectivePayableStatus;
  isOverdue: boolean;
  paidAt: string | null;
  notes: string;
  payments: PayablePaymentDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface PayablesSummaryDTO {
  referenceDate: string;
  totalOpenCents: number;
  totalOpen: number;
  totalPendingNotOverdueCents: number;
  totalPendingNotOverdue: number;
  totalOverdueCents: number;
  totalOverdue: number;
  totalPaidCents: number;
  totalPaid: number;
  totalCreditedCents: number;
  totalCredited: number;
  pendingCount: number;
  partialCount: number;
  overdueCount: number;
  paidCount: number;
  bySupplier: {
    supplierId: string;
    supplierName: string;
    openCents: number;
    open: number;
    overdueCents: number;
    overdue: number;
    paidCents: number;
    paid: number;
    titlesCount: number;
  }[];
}

export function getTodayLocalIsoDate(referenceDate?: string): string {
  if (referenceDate && /^\d{4}-\d{2}-\d{2}$/.test(referenceDate)) {
    return referenceDate;
  }
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function resolveEffectivePayableStatus(
  row: {
    status: string;
    dueDate: string;
    originalAmountCents: number;
    paidAmountCents: number;
    creditedAmountCents: number;
  },
  todayIso: string
): { effectiveStatus: EffectivePayableStatus; isOverdue: boolean; remainingCents: number } {
  const remainingCents = Math.max(
    0,
    row.originalAmountCents - row.paidAmountCents - row.creditedAmountCents
  );

  if (row.status === 'cancelled') {
    return { effectiveStatus: 'cancelled', isOverdue: false, remainingCents: 0 };
  }

  if (row.status === 'paid' || remainingCents === 0) {
    return { effectiveStatus: 'paid', isOverdue: false, remainingCents: 0 };
  }

  const isOverdue = row.dueDate < todayIso;
  if (isOverdue) {
    return { effectiveStatus: 'overdue', isOverdue: true, remainingCents };
  }

  if (row.paidAmountCents > 0) {
    return { effectiveStatus: 'partial', isOverdue: false, remainingCents };
  }

  return { effectiveStatus: 'pending', isOverdue: false, remainingCents };
}

async function hydratePayables(
  ctx: DatabaseContext,
  rows: {
    payable: typeof accountsPayable.$inferSelect;
    supplierName: string | null;
  }[],
  todayIso: string
): Promise<AccountPayableDTO[]> {
  if (rows.length === 0) return [];

  const payableIds = rows.map((r) => r.payable.id);
  const paymentRows = await ctx.db
    .select()
    .from(payablePayments)
    .where(inArray(payablePayments.payableId, payableIds))
    .orderBy(desc(payablePayments.paymentDate), desc(payablePayments.createdAt));

  const paymentsByPayable = new Map<string, PayablePaymentDTO[]>();
  for (const pay of paymentRows) {
    const list = paymentsByPayable.get(pay.payableId) ?? [];
    list.push({
      id: pay.id,
      payableId: pay.payableId,
      paymentDate: pay.paymentDate.toISOString(),
      method: pay.method,
      amountCents: pay.amountCents,
      amount: centsToReais(pay.amountCents),
      entryType: pay.entryType,
      referenceType: pay.referenceType,
      referenceId: pay.referenceId,
      note: pay.note,
      createdAt: pay.createdAt.toISOString(),
    });
    paymentsByPayable.set(pay.payableId, list);
  }

  return rows.map(({ payable, supplierName }) => {
    const { effectiveStatus, isOverdue, remainingCents } = resolveEffectivePayableStatus(
      payable,
      todayIso
    );

    return {
      id: payable.id,
      purchaseId: payable.purchaseId,
      supplierId: payable.supplierId,
      supplierName: supplierName ?? 'Fornecedor',
      installmentNumber: payable.installmentNumber,
      totalInstallments: payable.totalInstallments,
      description: payable.description,
      documentNumber: payable.documentNumber ?? '',
      dueDate: payable.dueDate,
      originalAmountCents: payable.originalAmountCents,
      originalAmount: centsToReais(payable.originalAmountCents),
      creditedAmountCents: payable.creditedAmountCents,
      creditedAmount: centsToReais(payable.creditedAmountCents),
      paidAmountCents: payable.paidAmountCents,
      paidAmount: centsToReais(payable.paidAmountCents),
      remainingAmountCents: remainingCents,
      remainingAmount: centsToReais(remainingCents),
      status: payable.status,
      effectiveStatus,
      isOverdue,
      paidAt: payable.paidAt ? payable.paidAt.toISOString() : null,
      notes: payable.notes ?? '',
      payments: paymentsByPayable.get(payable.id) ?? [],
      createdAt: payable.createdAt.toISOString(),
      updatedAt: payable.updatedAt.toISOString(),
    };
  });
}

export async function listPayables(
  ctx: DatabaseContext,
  options: {
    status?: 'all' | EffectivePayableStatus;
    supplierId?: string;
    purchaseId?: string;
    dueStart?: string;
    dueEnd?: string;
    search?: string;
    referenceDate?: string;
  } = {}
): Promise<AccountPayableDTO[]> {
  const todayIso = getTodayLocalIsoDate(options.referenceDate);
  const conditions = [];

  if (options.supplierId) {
    conditions.push(eq(accountsPayable.supplierId, options.supplierId));
  }
  if (options.purchaseId) {
    conditions.push(eq(accountsPayable.purchaseId, options.purchaseId));
  }
  if (options.dueStart && /^\d{4}-\d{2}-\d{2}$/.test(options.dueStart)) {
    conditions.push(gte(accountsPayable.dueDate, options.dueStart));
  }
  if (options.dueEnd && /^\d{4}-\d{2}-\d{2}$/.test(options.dueEnd)) {
    conditions.push(lte(accountsPayable.dueDate, options.dueEnd));
  }

  const rows = await ctx.db
    .select({
      payable: accountsPayable,
      supplierName: suppliers.name,
    })
    .from(accountsPayable)
    .leftJoin(suppliers, eq(accountsPayable.supplierId, suppliers.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(accountsPayable.dueDate), asc(accountsPayable.installmentNumber));

  let hydrated = await hydratePayables(ctx, rows, todayIso);

  if (options.status && options.status !== 'all') {
    hydrated = hydrated.filter((item) => item.effectiveStatus === options.status);
  }

  if (options.search && options.search.trim().length > 0) {
    const q = options.search.trim().toLowerCase();
    hydrated = hydrated.filter(
      (item) =>
        item.description.toLowerCase().includes(q) ||
        item.supplierName.toLowerCase().includes(q) ||
        item.documentNumber.toLowerCase().includes(q)
    );
  }

  return hydrated;
}

export async function getPayableById(
  ctx: DatabaseContext,
  id: string,
  referenceDate?: string
): Promise<AccountPayableDTO> {
  const todayIso = getTodayLocalIsoDate(referenceDate);
  const rows = await ctx.db
    .select({
      payable: accountsPayable,
      supplierName: suppliers.name,
    })
    .from(accountsPayable)
    .leftJoin(suppliers, eq(accountsPayable.supplierId, suppliers.id))
    .where(eq(accountsPayable.id, id))
    .limit(1);

  if (rows.length === 0) {
    throw new AppError(404, 'PAYABLE_NOT_FOUND', 'Conta a pagar não encontrada.');
  }

  const hydrated = await hydratePayables(ctx, rows, todayIso);
  return hydrated[0];
}

export async function getPayablesSummary(
  ctx: DatabaseContext,
  referenceDate?: string
): Promise<PayablesSummaryDTO> {
  const todayIso = getTodayLocalIsoDate(referenceDate);
  const all = await listPayables(ctx, { referenceDate: todayIso });

  let totalOpenCents = 0;
  let totalPendingNotOverdueCents = 0;
  let totalOverdueCents = 0;
  let totalPaidCents = 0;
  let totalCreditedCents = 0;
  let pendingCount = 0;
  let partialCount = 0;
  let overdueCount = 0;
  let paidCount = 0;

  const supplierAgg = new Map<
    string,
    {
      supplierId: string;
      supplierName: string;
      openCents: number;
      overdueCents: number;
      paidCents: number;
      titlesCount: number;
    }
  >();

  for (const item of all) {
    if (item.effectiveStatus === 'cancelled') continue;

    totalPaidCents += item.paidAmountCents;
    totalCreditedCents += item.creditedAmountCents;
    totalOpenCents += item.remainingAmountCents;

    if (item.effectiveStatus === 'paid') {
      paidCount += 1;
    } else if (item.effectiveStatus === 'overdue') {
      overdueCount += 1;
      totalOverdueCents += item.remainingAmountCents;
      if (item.paidAmountCents > 0) partialCount += 1;
    } else if (item.effectiveStatus === 'partial') {
      partialCount += 1;
      totalPendingNotOverdueCents += item.remainingAmountCents;
    } else if (item.effectiveStatus === 'pending') {
      pendingCount += 1;
      totalPendingNotOverdueCents += item.remainingAmountCents;
    }

    const sup = supplierAgg.get(item.supplierId) ?? {
      supplierId: item.supplierId,
      supplierName: item.supplierName,
      openCents: 0,
      overdueCents: 0,
      paidCents: 0,
      titlesCount: 0,
    };
    sup.titlesCount += 1;
    sup.openCents += item.remainingAmountCents;
    if (item.isOverdue) sup.overdueCents += item.remainingAmountCents;
    sup.paidCents += item.paidAmountCents;
    supplierAgg.set(item.supplierId, sup);
  }

  return {
    referenceDate: todayIso,
    totalOpenCents,
    totalOpen: centsToReais(totalOpenCents),
    totalPendingNotOverdueCents,
    totalPendingNotOverdue: centsToReais(totalPendingNotOverdueCents),
    totalOverdueCents,
    totalOverdue: centsToReais(totalOverdueCents),
    totalPaidCents,
    totalPaid: centsToReais(totalPaidCents),
    totalCreditedCents,
    totalCredited: centsToReais(totalCreditedCents),
    pendingCount,
    partialCount,
    overdueCount,
    paidCount,
    bySupplier: Array.from(supplierAgg.values())
      .map((s) => ({
        ...s,
        open: centsToReais(s.openCents),
        overdue: centsToReais(s.overdueCents),
        paid: centsToReais(s.paidCents),
      }))
      .sort((a, b) => b.openCents - a.openCents),
  };
}

export async function createStandalonePayable(
  ctx: DatabaseContext,
  input: {
    supplierId: string;
    description: string;
    documentNumber?: string | null;
    dueDate: string;
    originalAmountCents: number;
    notes?: string | null;
  }
): Promise<AccountPayableDTO> {
  const supRows = await ctx.db
    .select()
    .from(suppliers)
    .where(eq(suppliers.id, input.supplierId))
    .limit(1);

  if (supRows.length === 0) {
    throw new AppError(404, 'SUPPLIER_NOT_FOUND', 'Fornecedor não encontrado.');
  }

  const now = new Date();
  const id = makeId('ap');
  await ctx.db.insert(accountsPayable).values({
    id,
    purchaseId: null,
    supplierId: input.supplierId,
    installmentNumber: 1,
    totalInstallments: 1,
    description: input.description.trim(),
    documentNumber: input.documentNumber ?? null,
    dueDate: input.dueDate,
    originalAmountCents: input.originalAmountCents,
    creditedAmountCents: 0,
    paidAmountCents: 0,
    status: 'pending',
    paidAt: null,
    notes: input.notes ?? null,
    createdAt: now,
    updatedAt: now,
  });

  return getPayableById(ctx, id);
}

export async function registerPayablePayment(
  ctx: DatabaseContext,
  payableId: string,
  input: {
    amountCents: number;
    method: string;
    paymentDate?: string;
    note?: string | null;
    idempotencyKey?: string | null;
  }
): Promise<{ payable: AccountPayableDTO; payment: PayablePaymentDTO; deduplicated: boolean }> {
  if (input.idempotencyKey) {
    const existingPay = await ctx.db
      .select()
      .from(payablePayments)
      .where(eq(payablePayments.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existingPay.length > 0) {
      const pay = existingPay[0];
      const payable = await getPayableById(ctx, pay.payableId);
      const matched =
        payable.payments.find((p) => p.id === pay.id) ?? payable.payments[0];
      return { payable, payment: matched, deduplicated: true };
    }
  }

  const paymentId = await ctx.db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(accountsPayable)
      .where(eq(accountsPayable.id, payableId))
      .limit(1);

    if (rows.length === 0) {
      throw new AppError(404, 'PAYABLE_NOT_FOUND', 'Conta a pagar não encontrada.');
    }

    const current = rows[0];
    if (current.status === 'cancelled') {
      throw new AppError(409, 'PAYABLE_CANCELLED', 'Conta cancelada não pode receber pagamentos.');
    }

    const remainingCents =
      current.originalAmountCents - current.paidAmountCents - current.creditedAmountCents;

    if (remainingCents <= 0 || current.status === 'paid') {
      throw new AppError(409, 'PAYABLE_ALREADY_SETTLED', 'Esta conta a pagar já está quitada.');
    }

    if (input.amountCents > remainingCents) {
      throw new AppError(
        409,
        'PAYABLE_OVERPAYMENT',
        `Valor do pagamento (${centsToReais(input.amountCents).toFixed(2)}) excede o saldo em aberto (${centsToReais(remainingCents).toFixed(2)}).`
      );
    }

    const now = new Date();
    const paymentDate = input.paymentDate ? new Date(input.paymentDate) : now;
    const nextPaidCents = current.paidAmountCents + input.amountCents;
    const nextRemaining =
      current.originalAmountCents - nextPaidCents - current.creditedAmountCents;
    const nextStatus = nextRemaining === 0 ? 'paid' : 'partial';

    await tx
      .update(accountsPayable)
      .set({
        paidAmountCents: nextPaidCents,
        status: nextStatus,
        paidAt: nextStatus === 'paid' ? paymentDate : null,
        updatedAt: now,
      })
      .where(eq(accountsPayable.id, payableId));

    const newPayId = makeId('apay');
    await tx.insert(payablePayments).values({
      id: newPayId,
      payableId,
      paymentDate,
      method: input.method,
      amountCents: input.amountCents,
      entryType: 'payment',
      referenceType: 'payable_payment',
      referenceId: payableId,
      note: input.note ?? null,
      idempotencyKey: input.idempotencyKey ?? null,
      createdAt: now,
    });

    return newPayId;
  });

  const payable = await getPayableById(ctx, payableId);
  const payment = payable.payments.find((p) => p.id === paymentId) ?? payable.payments[0];
  return { payable, payment, deduplicated: false };
}
