import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { DatabaseContext, DatabaseInstance } from '../db';
import {
  accountsPayable,
  batchMovements,
  payablePayments,
  productBatches,
  productPriceHistory,
  products,
  purchaseItems,
  purchaseReturnItems,
  purchaseReturns,
  purchases,
  stockMovements,
  suppliers,
} from '../db/schema';
import { AppError } from '../utils/errors';
import { centsToReais } from '../utils/money';
import { makeId } from './categories.service';
import type { OperatorDTO } from './operators.service';
import {
  getTodayLocalIsoDate,
  resolveEffectivePayableStatus,
  type EffectivePayableStatus,
} from './payables.service';

export interface PurchaseItemDTO {
  id: string;
  purchaseId: string;
  productId: string;
  productName: string;
  unit: string;
  qty: number;
  unitCostCents: number;
  unitCost: number;
  discountCents: number;
  discount: number;
  lineTotalCents: number;
  lineTotal: number;
  returnedQty: number;
  availableToReturnQty: number;
}

export interface PurchasePayableSummaryDTO {
  id: string;
  installmentNumber: number;
  totalInstallments: number;
  dueDate: string;
  originalAmountCents: number;
  originalAmount: number;
  creditedAmountCents: number;
  paidAmountCents: number;
  remainingAmountCents: number;
  remainingAmount: number;
  status: string;
  effectiveStatus: EffectivePayableStatus;
}

export interface PurchaseReturnSummaryDTO {
  id: string;
  returnDate: string;
  reason: string;
  returnType: string;
  totalCents: number;
  total: number;
  financialSettlement: string;
  financialAppliedCents: number;
  supplierCreditCents: number;
  items: {
    id: string;
    purchaseItemId: string;
    productId: string;
    productName: string;
    qty: number;
    unitCostCents: number;
    lineTotalCents: number;
  }[];
}

export interface PurchaseDTO {
  id: string;
  supplierId: string;
  supplierName: string;
  documentNumber: string;
  purchaseDate: string;
  receivedAt: string | null;
  status: string;
  paymentMode: string;
  installmentsCount: number;
  firstDueDate: string | null;
  subtotalCents: number;
  subtotal: number;
  discountCents: number;
  discount: number;
  freightCents: number;
  freight: number;
  otherExpensesCents: number;
  otherExpenses: number;
  totalCents: number;
  total: number;
  notes: string;
  items: PurchaseItemDTO[];
  payables: PurchasePayableSummaryDTO[];
  returns: PurchaseReturnSummaryDTO[];
  createdAt: string;
  updatedAt: string;
}

type DbExecutor = Pick<
  DatabaseInstance,
  'select' | 'insert' | 'update' | 'delete'
>;

export function splitInstallmentsCents(totalCents: number, count: number): number[] {
  if (count <= 1) return [totalCents];
  const base = Math.floor(totalCents / count);
  const remainder = totalCents - base * count;
  const result: number[] = [];
  for (let i = 0; i < count; i += 1) {
    result.push(i < remainder ? base + 1 : base);
  }
  return result;
}

export function addMonthsToIsoDate(isoDate: string, monthsToAdd: number): string {
  const [yStr, mStr, dStr] = isoDate.split('-');
  const year = Number(yStr);
  const monthIndex = Number(mStr) - 1;
  const day = Number(dStr);
  const targetMonthIndex = monthIndex + monthsToAdd;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);
  return `${targetYear}-${String(normalizedMonth + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

async function hydratePurchases(
  ctx: DatabaseContext,
  rows: {
    purchase: typeof purchases.$inferSelect;
    supplierName: string | null;
  }[]
): Promise<PurchaseDTO[]> {
  if (rows.length === 0) return [];

  const purchaseIds = rows.map((r) => r.purchase.id);
  const todayIso = getTodayLocalIsoDate();

  const [itemRows, payableRows, returnRows] = await Promise.all([
    ctx.db
      .select()
      .from(purchaseItems)
      .where(inArray(purchaseItems.purchaseId, purchaseIds)),
    ctx.db
      .select()
      .from(accountsPayable)
      .where(inArray(accountsPayable.purchaseId, purchaseIds)),
    ctx.db
      .select()
      .from(purchaseReturns)
      .where(inArray(purchaseReturns.purchaseId, purchaseIds))
      .orderBy(desc(purchaseReturns.returnDate)),
  ]);

  const returnIds = returnRows.map((r) => r.id);
  const returnItemRows =
    returnIds.length > 0
      ? await ctx.db
          .select()
          .from(purchaseReturnItems)
          .where(inArray(purchaseReturnItems.returnId, returnIds))
      : [];

  const itemsByPurchase = new Map<string, PurchaseItemDTO[]>();
  for (const it of itemRows) {
    const list = itemsByPurchase.get(it.purchaseId) ?? [];
    list.push({
      id: it.id,
      purchaseId: it.purchaseId,
      productId: it.productId,
      productName: it.productName,
      unit: it.unit,
      qty: it.qty,
      unitCostCents: it.unitCostCents,
      unitCost: centsToReais(it.unitCostCents),
      discountCents: it.discountCents,
      discount: centsToReais(it.discountCents),
      lineTotalCents: it.lineTotalCents,
      lineTotal: centsToReais(it.lineTotalCents),
      returnedQty: it.returnedQty,
      availableToReturnQty: Math.max(0, it.qty - it.returnedQty),
    });
    itemsByPurchase.set(it.purchaseId, list);
  }

  const payablesByPurchase = new Map<string, PurchasePayableSummaryDTO[]>();
  for (const ap of payableRows) {
    if (!ap.purchaseId) continue;
    const { effectiveStatus, remainingCents } = resolveEffectivePayableStatus(ap, todayIso);
    const list = payablesByPurchase.get(ap.purchaseId) ?? [];
    list.push({
      id: ap.id,
      installmentNumber: ap.installmentNumber,
      totalInstallments: ap.totalInstallments,
      dueDate: ap.dueDate,
      originalAmountCents: ap.originalAmountCents,
      originalAmount: centsToReais(ap.originalAmountCents),
      creditedAmountCents: ap.creditedAmountCents,
      paidAmountCents: ap.paidAmountCents,
      remainingAmountCents: remainingCents,
      remainingAmount: centsToReais(remainingCents),
      status: ap.status,
      effectiveStatus,
    });
    payablesByPurchase.set(ap.purchaseId, list);
  }

  for (const list of payablesByPurchase.values()) {
    list.sort((a, b) => a.installmentNumber - b.installmentNumber);
  }

  const returnItemsByReturn = new Map<string, PurchaseReturnSummaryDTO['items']>();
  for (const ri of returnItemRows) {
    const list = returnItemsByReturn.get(ri.returnId) ?? [];
    list.push({
      id: ri.id,
      purchaseItemId: ri.purchaseItemId,
      productId: ri.productId,
      productName: ri.productName,
      qty: ri.qty,
      unitCostCents: ri.unitCostCents,
      lineTotalCents: ri.lineTotalCents,
    });
    returnItemsByReturn.set(ri.returnId, list);
  }

  const returnsByPurchase = new Map<string, PurchaseReturnSummaryDTO[]>();
  for (const ret of returnRows) {
    const list = returnsByPurchase.get(ret.purchaseId) ?? [];
    list.push({
      id: ret.id,
      returnDate: ret.returnDate.toISOString(),
      reason: ret.reason,
      returnType: ret.returnType,
      totalCents: ret.totalCents,
      total: centsToReais(ret.totalCents),
      financialSettlement: ret.financialSettlement,
      financialAppliedCents: ret.financialAppliedCents,
      supplierCreditCents: ret.supplierCreditCents,
      items: returnItemsByReturn.get(ret.id) ?? [],
    });
    returnsByPurchase.set(ret.purchaseId, list);
  }

  return rows.map(({ purchase, supplierName }) => ({
    id: purchase.id,
    supplierId: purchase.supplierId,
    supplierName: supplierName ?? 'Fornecedor',
    documentNumber: purchase.documentNumber ?? '',
    purchaseDate: purchase.purchaseDate.toISOString(),
    receivedAt: purchase.receivedAt ? purchase.receivedAt.toISOString() : null,
    status: purchase.status,
    paymentMode: purchase.paymentMode,
    installmentsCount: purchase.installmentsCount,
    firstDueDate: purchase.firstDueDate,
    subtotalCents: purchase.subtotalCents,
    subtotal: centsToReais(purchase.subtotalCents),
    discountCents: purchase.discountCents,
    discount: centsToReais(purchase.discountCents),
    freightCents: purchase.freightCents,
    freight: centsToReais(purchase.freightCents),
    otherExpensesCents: purchase.otherExpensesCents,
    otherExpenses: centsToReais(purchase.otherExpensesCents),
    totalCents: purchase.totalCents,
    total: centsToReais(purchase.totalCents),
    notes: purchase.notes ?? '',
    items: itemsByPurchase.get(purchase.id) ?? [],
    payables: payablesByPurchase.get(purchase.id) ?? [],
    returns: returnsByPurchase.get(purchase.id) ?? [],
    createdAt: purchase.createdAt.toISOString(),
    updatedAt: purchase.updatedAt.toISOString(),
  }));
}

export async function listPurchases(
  ctx: DatabaseContext,
  options: {
    status?: 'all' | 'draft' | 'received' | 'cancelled';
    supplierId?: string;
    search?: string;
  } = {}
): Promise<PurchaseDTO[]> {
  const conditions = [];
  if (options.status && options.status !== 'all') {
    conditions.push(eq(purchases.status, options.status));
  }
  if (options.supplierId) {
    conditions.push(eq(purchases.supplierId, options.supplierId));
  }

  const rows = await ctx.db
    .select({
      purchase: purchases,
      supplierName: suppliers.name,
    })
    .from(purchases)
    .leftJoin(suppliers, eq(purchases.supplierId, suppliers.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(purchases.purchaseDate), desc(purchases.createdAt));

  let hydrated = await hydratePurchases(ctx, rows);

  if (options.search && options.search.trim().length > 0) {
    const q = options.search.trim().toLowerCase();
    hydrated = hydrated.filter(
      (p) =>
        p.supplierName.toLowerCase().includes(q) ||
        p.documentNumber.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.items.some((it) => it.productName.toLowerCase().includes(q))
    );
  }

  return hydrated;
}

export async function getPurchaseById(
  ctx: DatabaseContext,
  id: string
): Promise<PurchaseDTO> {
  const rows = await ctx.db
    .select({
      purchase: purchases,
      supplierName: suppliers.name,
    })
    .from(purchases)
    .leftJoin(suppliers, eq(purchases.supplierId, suppliers.id))
    .where(eq(purchases.id, id))
    .limit(1);

  if (rows.length === 0) {
    throw new AppError(404, 'PURCHASE_NOT_FOUND', 'Compra não encontrada.');
  }

  const hydrated = await hydratePurchases(ctx, rows);
  return hydrated[0];
}

async function preparePurchaseItemsAndTotals(
  tx: DbExecutor,
  itemsInput: {
    productId: string;
    qty: number;
    unit?: string;
    unitCostCents: number;
    discountCents: number;
  }[],
  discountCents: number,
  freightCents: number,
  otherExpensesCents: number
) {
  let subtotalCents = 0;
  const preparedItems: {
    id: string;
    productId: string;
    productName: string;
    unit: string;
    qty: number;
    unitCostCents: number;
    discountCents: number;
    lineTotalCents: number;
  }[] = [];

  for (const item of itemsInput) {
    const prodRows = await tx
      .select()
      .from(products)
      .where(eq(products.id, item.productId))
      .limit(1);

    if (prodRows.length === 0) {
      throw new AppError(
        404,
        'PRODUCT_NOT_FOUND',
        `Produto "${item.productId}" não encontrado no catálogo.`
      );
    }

    const prod = prodRows[0];
    const grossLine = item.qty * item.unitCostCents;
    if (item.discountCents > grossLine) {
      throw new AppError(
        400,
        'INVALID_ITEM_DISCOUNT',
        `Desconto do item "${prod.name}" excede o valor bruto do item.`
      );
    }

    const lineTotalCents = grossLine - item.discountCents;
    subtotalCents += lineTotalCents;

    preparedItems.push({
      id: makeId('pitem'),
      productId: prod.id,
      productName: prod.name,
      unit: item.unit?.trim() || prod.unit || 'un',
      qty: item.qty,
      unitCostCents: item.unitCostCents,
      discountCents: item.discountCents,
      lineTotalCents,
    });
  }

  if (discountCents > subtotalCents) {
    throw new AppError(
      400,
      'INVALID_PURCHASE_DISCOUNT',
      'Desconto geral não pode ser maior que o subtotal dos itens.'
    );
  }

  const totalCents = subtotalCents - discountCents + freightCents + otherExpensesCents;
  return { preparedItems, subtotalCents, totalCents };
}

export interface ReceivePurchaseBatchInput {
  productId: string;
  batchNumber: string;
  qty: number;
  unitCostCents?: number | null;
  manufactureDate?: string | null;
  expiryDate: string;
  notes?: string | null;
}

export interface ReceivePurchaseOptions {
  receivedAt?: string;
  paymentMode?: 'cash' | 'installments';
  installmentsCount?: number;
  firstDueDate?: string | null;
  installments?: { dueDate: string; amountCents: number }[];
  payCashNow?: boolean;
  cashPaymentMethod?: string;
  batches?: ReceivePurchaseBatchInput[];
  actor?: OperatorDTO | null;
  idempotencyKey?: string | null;
}

async function executeReceivePurchaseInTx(
  tx: DbExecutor,
  purchaseId: string,
  options: ReceivePurchaseOptions
): Promise<void> {
  const now = new Date();
  const receivedAt = options.receivedAt ? new Date(options.receivedAt) : now;

  // Fetch current purchase first to verify state and capture defaults
  const existingRows = await tx
    .select()
    .from(purchases)
    .where(eq(purchases.id, purchaseId))
    .limit(1);

  if (existingRows.length === 0) {
    throw new AppError(404, 'PURCHASE_NOT_FOUND', 'Compra não encontrada.');
  }

  const current = existingRows[0];
  if (current.status === 'received') {
    throw new AppError(
      409,
      'PURCHASE_ALREADY_RECEIVED',
      'Esta compra já foi recebida anteriormente.'
    );
  }
  if (current.status === 'cancelled') {
    throw new AppError(
      409,
      'PURCHASE_CANCELLED',
      'Compra cancelada não pode ser recebida.'
    );
  }

  const effectivePaymentMode = options.paymentMode ?? (current.paymentMode as 'cash' | 'installments');
  const effectiveInstallmentsCount =
    effectivePaymentMode === 'cash'
      ? 1
      : options.installments && options.installments.length > 0
        ? options.installments.length
        : options.installmentsCount ?? current.installmentsCount ?? 1;

  const receivedIsoDate = getTodayLocalIsoDate(receivedAt.toISOString().slice(0, 10));
  const effectiveFirstDueDate =
    options.firstDueDate ?? current.firstDueDate ?? receivedIsoDate;

  // Atomically claim receipt only if still draft
  const claimed = await tx
    .update(purchases)
    .set({
      status: 'received',
      receivedAt,
      paymentMode: effectivePaymentMode,
      installmentsCount: effectiveInstallmentsCount,
      firstDueDate: effectiveFirstDueDate,
      receiveIdempotencyKey: options.idempotencyKey ?? null,
      updatedAt: now,
    })
    .where(and(eq(purchases.id, purchaseId), eq(purchases.status, 'draft')))
    .returning();

  if (claimed.length === 0) {
    throw new AppError(
      409,
      'PURCHASE_ALREADY_RECEIVED',
      'Esta compra já foi recebida anteriormente.'
    );
  }

  const items = await tx
    .select()
    .from(purchaseItems)
    .where(eq(purchaseItems.purchaseId, purchaseId));

  if (items.length === 0) {
    throw new AppError(400, 'EMPTY_PURCHASE', 'Compra sem itens não pode ser recebida.');
  }

  // Update stock, create stock movements, and record acquisition cost + price history
  const itemQtyByProduct = new Map<string, number>();
  const unitCostByProduct = new Map<string, number>();

  for (const item of items) {
    const prodRows = await tx
      .select()
      .from(products)
      .where(eq(products.id, item.productId))
      .limit(1);

    if (prodRows.length === 0) {
      throw new AppError(
        404,
        'PRODUCT_NOT_FOUND',
        `Produto "${item.productName}" não encontrado para atualização de estoque.`
      );
    }

    const prod = prodRows[0];
    const previousStock = prod.stock;
    const newStock = previousStock + item.qty;

    // Net unit acquisition cost in integer cents
    const acquisitionUnitCostCents = Math.round(item.lineTotalCents / item.qty);
    itemQtyByProduct.set(prod.id, (itemQtyByProduct.get(prod.id) ?? 0) + item.qty);
    unitCostByProduct.set(prod.id, acquisitionUnitCostCents);
    const costChanged = prod.costPriceCents !== acquisitionUnitCostCents;

    await tx
      .update(products)
      .set({
        stock: sql`${products.stock} + ${item.qty}`,
        costPriceCents: acquisitionUnitCostCents,
        updatedAt: now,
      })
      .where(eq(products.id, prod.id));

    await tx.insert(stockMovements).values({
      id: makeId('mov'),
      productId: prod.id,
      movementType: 'entry',
      qtyDelta: item.qty,
      previousStock,
      newStock,
      referenceType: 'purchase',
      referenceId: purchaseId,
      note: `Entrada por recebimento da compra ${current.documentNumber || purchaseId}`,
      createdAt: receivedAt,
    });

    if (costChanged) {
      await tx.insert(productPriceHistory).values({
        id: makeId('prc'),
        productId: prod.id,
        changeType: 'cost_price',
        previousSalePriceCents: prod.salePriceCents,
        newSalePriceCents: prod.salePriceCents,
        previousCostPriceCents: prod.costPriceCents,
        newCostPriceCents: acquisitionUnitCostCents,
        reason: `Custo de aquisição atualizado no recebimento da compra ${current.documentNumber || purchaseId}`,
        createdAt: receivedAt,
      });
    }
  }

  // Register batches informed during purchase receipt
  if (options.batches && options.batches.length > 0) {
    const batchQtyByProduct = new Map<string, number>();
    for (const b of options.batches) {
      batchQtyByProduct.set(
        b.productId,
        (batchQtyByProduct.get(b.productId) ?? 0) + b.qty
      );
    }

    for (const [productId, totalBatchQty] of batchQtyByProduct.entries()) {
      const purchasedQty = itemQtyByProduct.get(productId);
      if (!purchasedQty) {
        throw new AppError(
          400,
          'BATCH_PRODUCT_NOT_IN_PURCHASE',
          `Produto "${productId}" informado nos lotes não faz parte desta compra.`
        );
      }
      if (totalBatchQty > purchasedQty) {
        throw new AppError(
          400,
          'INVALID_BATCH_QTY',
          `A soma das quantidades nos lotes (${totalBatchQty}) excede a quantidade comprada (${purchasedQty}).`
        );
      }
    }

    for (const b of options.batches) {
      const trimmedBatch = b.batchNumber.trim();
      const dupBatch = await tx
        .select({ id: productBatches.id })
        .from(productBatches)
        .where(
          and(
            eq(productBatches.productId, b.productId),
            eq(productBatches.batchNumber, trimmedBatch)
          )
        )
        .limit(1);

      if (dupBatch.length > 0) {
        throw new AppError(
          409,
          'DUPLICATE_BATCH_NUMBER',
          `Lote "${trimmedBatch}" já está cadastrado para este produto.`
        );
      }

      const batchId = makeId('lote');
      const batchCostCents = b.unitCostCents ?? unitCostByProduct.get(b.productId) ?? null;

      await tx
        .update(products)
        .set({ trackBatches: true, updatedAt: now })
        .where(eq(products.id, b.productId));

      await tx.insert(productBatches).values({
        id: batchId,
        productId: b.productId,
        batchNumber: trimmedBatch,
        qty: b.qty,
        initialQty: b.qty,
        unitCostCents: batchCostCents,
        manufactureDate: b.manufactureDate ?? null,
        expiryDate: b.expiryDate,
        supplierId: current.supplierId,
        purchaseId,
        notes: b.notes ?? `Entrada na compra ${current.documentNumber || purchaseId}`,
        active: true,
        createdAt: now,
        updatedAt: now,
      });

      await tx.insert(batchMovements).values({
        id: makeId('bmov'),
        batchId,
        productId: b.productId,
        movementType: 'entry',
        qtyDelta: b.qty,
        previousQty: 0,
        newQty: b.qty,
        referenceType: 'purchase',
        referenceId: purchaseId,
        reason: `Recebimento da compra ${current.documentNumber || purchaseId}`,
        operatorId: options.actor?.id ?? null,
        operatorName: options.actor?.name ?? null,
        createdAt: receivedAt,
      });
    }
  }

  // Generate Accounts Payable entries atomically
  const totalCents = current.totalCents;
  if (totalCents > 0) {
    let plan: { dueDate: string; amountCents: number }[] = [];

    if (options.installments && options.installments.length > 0) {
      const sum = options.installments.reduce((acc, it) => acc + it.amountCents, 0);
      if (sum !== totalCents) {
        throw new AppError(
          400,
          'INVALID_INSTALLMENT_TOTAL',
          `A soma das parcelas (${centsToReais(sum).toFixed(2)}) deve ser igual ao total da compra (${centsToReais(totalCents).toFixed(2)}).`
        );
      }
      plan = options.installments;
    } else if (effectivePaymentMode === 'cash') {
      plan = [{ dueDate: effectiveFirstDueDate, amountCents: totalCents }];
    } else {
      const parts = splitInstallmentsCents(totalCents, effectiveInstallmentsCount);
      plan = parts.map((amountCents, index) => ({
        dueDate: addMonthsToIsoDate(effectiveFirstDueDate, index),
        amountCents,
      }));
    }

    const totalInstallments = plan.length;
    const docLabel = current.documentNumber
      ? `NF/Doc ${current.documentNumber}`
      : `Compra ${purchaseId}`;

    for (let idx = 0; idx < plan.length; idx += 1) {
      const part = plan[idx];
      const installmentNumber = idx + 1;
      const isImmediateCashPaid =
        effectivePaymentMode === 'cash' && options.payCashNow === true && idx === 0;
      const payableId = makeId('ap');

      await tx.insert(accountsPayable).values({
        id: payableId,
        purchaseId,
        supplierId: current.supplierId,
        installmentNumber,
        totalInstallments,
        description:
          totalInstallments > 1
            ? `${docLabel} — Parcela ${installmentNumber}/${totalInstallments}`
            : `${docLabel} — Pagamento à vista`,
        documentNumber: current.documentNumber,
        dueDate: part.dueDate,
        originalAmountCents: part.amountCents,
        creditedAmountCents: 0,
        paidAmountCents: isImmediateCashPaid ? part.amountCents : 0,
        status: isImmediateCashPaid ? 'paid' : 'pending',
        paidAt: isImmediateCashPaid ? receivedAt : null,
        notes: current.notes,
        createdAt: now,
        updatedAt: now,
      });

      if (isImmediateCashPaid) {
        await tx.insert(payablePayments).values({
          id: makeId('apay'),
          payableId,
          paymentDate: receivedAt,
          method: options.cashPaymentMethod || 'Pix',
          amountCents: part.amountCents,
          entryType: 'payment',
          referenceType: 'purchase',
          referenceId: purchaseId,
          note: `Pagamento imediato no recebimento (${docLabel})`,
          createdAt: now,
        });
      }
    }
  }
}

export async function createPurchase(
  ctx: DatabaseContext,
  input: {
    id?: string;
    supplierId: string;
    documentNumber?: string | null;
    purchaseDate?: string;
    paymentMode: 'cash' | 'installments';
    installmentsCount: number;
    firstDueDate?: string | null;
    discountCents: number;
    freightCents: number;
    otherExpensesCents: number;
    notes?: string | null;
    items: {
      productId: string;
      qty: number;
      unit?: string;
      unitCostCents: number;
      discountCents: number;
    }[];
    receiveNow?: boolean;
    receivedAt?: string;
    payCashNow?: boolean;
    cashPaymentMethod?: string;
    installments?: { dueDate: string; amountCents: number }[];
    batches?: ReceivePurchaseBatchInput[];
    actor?: OperatorDTO | null;
    idempotencyKey?: string | null;
  }
): Promise<PurchaseDTO> {
  if (input.receiveNow && input.idempotencyKey) {
    const existing = await ctx.db
      .select({ id: purchases.id })
      .from(purchases)
      .where(eq(purchases.receiveIdempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing.length > 0) {
      return getPurchaseById(ctx, existing[0].id);
    }
  }

  const purchaseId = await ctx.db.transaction(async (tx) => {
    const supRows = await tx
      .select()
      .from(suppliers)
      .where(eq(suppliers.id, input.supplierId))
      .limit(1);

    if (supRows.length === 0) {
      throw new AppError(404, 'SUPPLIER_NOT_FOUND', 'Fornecedor não encontrado.');
    }
    if (!supRows[0].active) {
      throw new AppError(
        400,
        'SUPPLIER_INACTIVE',
        `Fornecedor "${supRows[0].name}" está inativo.`
      );
    }

    const { preparedItems, subtotalCents, totalCents } =
      await preparePurchaseItemsAndTotals(
        tx,
        input.items,
        input.discountCents,
        input.freightCents,
        input.otherExpensesCents
      );

    const now = new Date();
    const purchaseDate = input.purchaseDate ? new Date(input.purchaseDate) : now;
    const newId = input.id ?? makeId('pur');
    const installmentsCount =
      input.paymentMode === 'cash' ? 1 : input.installmentsCount;
    const firstDueDate =
      input.firstDueDate ?? getTodayLocalIsoDate(purchaseDate.toISOString().slice(0, 10));

    await tx.insert(purchases).values({
      id: newId,
      supplierId: input.supplierId,
      documentNumber: input.documentNumber ?? null,
      purchaseDate,
      receivedAt: null,
      status: 'draft',
      paymentMode: input.paymentMode,
      installmentsCount,
      firstDueDate,
      subtotalCents,
      discountCents: input.discountCents,
      freightCents: input.freightCents,
      otherExpensesCents: input.otherExpensesCents,
      totalCents,
      notes: input.notes ?? null,
      receiveIdempotencyKey: null,
      createdAt: now,
      updatedAt: now,
    });

    await tx.insert(purchaseItems).values(
      preparedItems.map((it) => ({
        id: it.id,
        purchaseId: newId,
        productId: it.productId,
        productName: it.productName,
        unit: it.unit,
        qty: it.qty,
        unitCostCents: it.unitCostCents,
        discountCents: it.discountCents,
        lineTotalCents: it.lineTotalCents,
        returnedQty: 0,
      }))
    );

    if (input.receiveNow) {
      await executeReceivePurchaseInTx(tx, newId, {
        receivedAt: input.receivedAt,
        paymentMode: input.paymentMode,
        installmentsCount,
        firstDueDate,
        installments: input.installments,
        payCashNow: input.payCashNow,
        cashPaymentMethod: input.cashPaymentMethod,
        batches: input.batches,
        actor: input.actor,
        idempotencyKey: input.idempotencyKey,
      });
    }

    return newId;
  });

  return getPurchaseById(ctx, purchaseId);
}

export async function updateDraftPurchase(
  ctx: DatabaseContext,
  id: string,
  input: {
    supplierId?: string;
    documentNumber?: string | null;
    purchaseDate?: string;
    paymentMode?: 'cash' | 'installments';
    installmentsCount?: number;
    firstDueDate?: string | null;
    discountCents?: number;
    freightCents?: number;
    otherExpensesCents?: number;
    notes?: string | null;
    items?: {
      productId: string;
      qty: number;
      unit?: string;
      unitCostCents: number;
      discountCents: number;
    }[];
  }
): Promise<PurchaseDTO> {
  await ctx.db.transaction(async (tx) => {
    const existingRows = await tx
      .select()
      .from(purchases)
      .where(eq(purchases.id, id))
      .limit(1);

    if (existingRows.length === 0) {
      throw new AppError(404, 'PURCHASE_NOT_FOUND', 'Compra não encontrada.');
    }

    const current = existingRows[0];
    if (current.status !== 'draft') {
      throw new AppError(
        409,
        'PURCHASE_LOCKED',
        'Apenas compras em rascunho podem ser alteradas.'
      );
    }

    const nextSupplierId = input.supplierId ?? current.supplierId;
    if (input.supplierId) {
      const supRows = await tx
        .select()
        .from(suppliers)
        .where(eq(suppliers.id, input.supplierId))
        .limit(1);
      if (supRows.length === 0) {
        throw new AppError(404, 'SUPPLIER_NOT_FOUND', 'Fornecedor não encontrado.');
      }
      if (!supRows[0].active) {
        throw new AppError(400, 'SUPPLIER_INACTIVE', 'Fornecedor inativo.');
      }
    }

    const nextDiscount = input.discountCents ?? current.discountCents;
    const nextFreight = input.freightCents ?? current.freightCents;
    const nextOther = input.otherExpensesCents ?? current.otherExpensesCents;

    let nextSubtotal = current.subtotalCents;
    let nextTotal = Math.max(0, nextSubtotal - nextDiscount) + nextFreight + nextOther;

    if (input.items) {
      const prepared = await preparePurchaseItemsAndTotals(
        tx,
        input.items,
        nextDiscount,
        nextFreight,
        nextOther
      );
      nextSubtotal = prepared.subtotalCents;
      nextTotal = prepared.totalCents;

      await tx.delete(purchaseItems).where(eq(purchaseItems.purchaseId, id));
      await tx.insert(purchaseItems).values(
        prepared.preparedItems.map((it) => ({
          id: it.id,
          purchaseId: id,
          productId: it.productId,
          productName: it.productName,
          unit: it.unit,
          qty: it.qty,
          unitCostCents: it.unitCostCents,
          discountCents: it.discountCents,
          lineTotalCents: it.lineTotalCents,
          returnedQty: 0,
        }))
      );
    } else if (nextDiscount > nextSubtotal) {
      throw new AppError(
        400,
        'INVALID_PURCHASE_DISCOUNT',
        'Desconto geral não pode ser maior que o subtotal dos itens.'
      );
    }

    const nextPaymentMode = input.paymentMode ?? (current.paymentMode as 'cash' | 'installments');
    const nextInstallmentsCount =
      nextPaymentMode === 'cash'
        ? 1
        : input.installmentsCount ?? current.installmentsCount;

    await tx
      .update(purchases)
      .set({
        supplierId: nextSupplierId,
        documentNumber:
          input.documentNumber !== undefined ? input.documentNumber : current.documentNumber,
        purchaseDate: input.purchaseDate ? new Date(input.purchaseDate) : current.purchaseDate,
        paymentMode: nextPaymentMode,
        installmentsCount: nextInstallmentsCount,
        firstDueDate:
          input.firstDueDate !== undefined ? input.firstDueDate : current.firstDueDate,
        subtotalCents: nextSubtotal,
        discountCents: nextDiscount,
        freightCents: nextFreight,
        otherExpensesCents: nextOther,
        totalCents: nextTotal,
        notes: input.notes !== undefined ? input.notes : current.notes,
        updatedAt: new Date(),
      })
      .where(eq(purchases.id, id));
  });

  return getPurchaseById(ctx, id);
}

export async function receivePurchase(
  ctx: DatabaseContext,
  purchaseId: string,
  options: ReceivePurchaseOptions = {}
): Promise<{ purchase: PurchaseDTO; deduplicated: boolean }> {
  if (options.idempotencyKey) {
    const existing = await ctx.db
      .select({ id: purchases.id })
      .from(purchases)
      .where(
        and(
          eq(purchases.id, purchaseId),
          eq(purchases.receiveIdempotencyKey, options.idempotencyKey)
        )
      )
      .limit(1);
    if (existing.length > 0) {
      const purchase = await getPurchaseById(ctx, purchaseId);
      return { purchase, deduplicated: true };
    }
  }

  await ctx.db.transaction(async (tx) => {
    await executeReceivePurchaseInTx(tx, purchaseId, options);
  });

  const purchase = await getPurchaseById(ctx, purchaseId);
  return { purchase, deduplicated: false };
}

export async function cancelOrDeleteDraftPurchase(
  ctx: DatabaseContext,
  purchaseId: string,
  mode: 'cancel' | 'delete'
): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(purchases)
      .where(eq(purchases.id, purchaseId))
      .limit(1);

    if (rows.length === 0) {
      throw new AppError(404, 'PURCHASE_NOT_FOUND', 'Compra não encontrada.');
    }

    if (rows[0].status !== 'draft') {
      throw new AppError(
        409,
        'PURCHASE_LOCKED',
        'Compras já recebidas ou canceladas não podem ser excluídas ou canceladas. Use Devolução ao Fornecedor se necessário.'
      );
    }

    if (mode === 'delete') {
      await tx.delete(purchases).where(eq(purchases.id, purchaseId));
    } else {
      await tx
        .update(purchases)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(eq(purchases.id, purchaseId));
    }
  });
}
