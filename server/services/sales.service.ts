import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import {
  batchMovements,
  cashSessions,
  categories,
  customerReceivables,
  customers,
  payments,
  productBatches,
  productKitItems,
  products,
  promotions,
  saleAppliedDiscounts,
  saleItemKitComponents,
  saleItems,
  sales,
  stockMovements,
} from '../db/schema';
import { AppError } from '../utils/errors';
import { centsToReais } from '../utils/money';
import { makeId } from './categories.service';
import { toLocalIsoDate } from './cash.service';
import { addDaysToIsoDate, adjustCustomerStoreCreditInTx } from './customers.service';
import { calculateAndRecordSaleCommissionInTx } from './goalsCommissions.service';
import {
  recordAuditLog,
  resolveOperatorWithPermission,
  type OperatorDTO,
} from './operators.service';
import { evaluateCartPromotionsInTx } from './promotions.service';

export interface SaleItemKitComponentDTO {
  id: string;
  kitProductId: string | null;
  componentProductId: string | null;
  componentName: string;
  qtyPerKit: number;
  totalQty: number;
  unitCostCents: number | null;
}

export interface SaleItemDTO {
  id: string;
  productId: string | null;
  name: string;
  qty: number;
  returnedQty: number;
  availableReturnQty: number;
  unitPriceCents: number;
  unitPrice: number;
  lineTotalCents: number;
  lineTotal: number;
  promotionDiscountCents: number;
  isKit: boolean;
  kitComponents: SaleItemKitComponentDTO[];
}

export interface PaymentDTO {
  id: string;
  method: string;
  amountCents: number;
  amount: number;
  amountReceivedCents: number | null;
  amountReceived: number | null;
  changeCents: number | null;
  change: number | null;
  paidAt: string;
}

export interface SaleAppliedDiscountDTO {
  id: string;
  promotionId: string | null;
  discountSource: string;
  description: string;
  discountCents: number;
  discount: number;
  operatorId: string | null;
}

export interface SaleDTO {
  id: string;
  saleNumber: number | null;
  timestamp: string;
  soldAt: string;
  items: SaleItemDTO[];
  payments: PaymentDTO[];
  appliedDiscounts: SaleAppliedDiscountDTO[];
  paymentMethod: string;
  subtotalCents: number;
  subtotal: number;
  discountPercent: number;
  discountCents: number;
  promotionDiscountCents: number;
  promotionDiscount: number;
  manualDiscountCents: number;
  manualDiscount: number;
  totalCents: number;
  total: number;
  returnedCents: number;
  returned: number;
  netTotalCents: number;
  netTotal: number;
  amountReceivedCents: number | null;
  amountReceived?: number;
  changeCents: number | null;
  change?: number;
  cashSessionId: string | null;
  customerId: string | null;
  customerName: string | null;
  operatorId: string | null;
  operatorName: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  cancelledBy: string | null;
  downPaymentCents: number;
  downPayment: number;
  downPaymentMethod: string | null;
  financedCents: number;
  financed: number;
  creditIntervalDays: number;
  status: string;
}

async function hydrateSales(
  ctx: DatabaseContext,
  saleRows: (typeof sales.$inferSelect)[]
): Promise<SaleDTO[]> {
  if (saleRows.length === 0) return [];

  const saleIds = saleRows.map((s) => s.id);
  const [itemRows, paymentRows, appliedRows] = await Promise.all([
    ctx.db.select().from(saleItems).where(inArray(saleItems.saleId, saleIds)),
    ctx.db.select().from(payments).where(inArray(payments.saleId, saleIds)),
    ctx.db
      .select()
      .from(saleAppliedDiscounts)
      .where(inArray(saleAppliedDiscounts.saleId, saleIds)),
  ]);

  const itemIds = itemRows.map((i) => i.id);
  const kitCompRows =
    itemIds.length > 0
      ? await ctx.db
          .select()
          .from(saleItemKitComponents)
          .where(inArray(saleItemKitComponents.saleItemId, itemIds))
      : [];

  const kitCompsByItem = new Map<string, SaleItemKitComponentDTO[]>();
  for (const kc of kitCompRows) {
    const list = kitCompsByItem.get(kc.saleItemId) ?? [];
    list.push({
      id: kc.id,
      kitProductId: kc.kitProductId,
      componentProductId: kc.componentProductId,
      componentName: kc.componentName,
      qtyPerKit: kc.qtyPerKit,
      totalQty: kc.totalQty,
      unitCostCents: kc.unitCostCents,
    });
    kitCompsByItem.set(kc.saleItemId, list);
  }

  const itemsBySale = new Map<string, SaleItemDTO[]>();
  for (const row of itemRows) {
    const list = itemsBySale.get(row.saleId) ?? [];
    list.push({
      id: row.id,
      productId: row.productId,
      name: row.productName,
      qty: row.qty,
      returnedQty: row.returnedQty,
      availableReturnQty: Math.max(0, row.qty - row.returnedQty),
      unitPriceCents: row.unitPriceCents,
      unitPrice: centsToReais(row.unitPriceCents),
      lineTotalCents: row.lineTotalCents,
      lineTotal: centsToReais(row.lineTotalCents),
      promotionDiscountCents: row.promotionDiscountCents,
      isKit: row.isKit,
      kitComponents: kitCompsByItem.get(row.id) ?? [],
    });
    itemsBySale.set(row.saleId, list);
  }

  const paymentsBySale = new Map<string, PaymentDTO[]>();
  for (const row of paymentRows) {
    const list = paymentsBySale.get(row.saleId) ?? [];
    list.push({
      id: row.id,
      method: row.method,
      amountCents: row.amountCents,
      amount: centsToReais(row.amountCents),
      amountReceivedCents: row.amountReceivedCents,
      amountReceived:
        row.amountReceivedCents !== null ? centsToReais(row.amountReceivedCents) : null,
      changeCents: row.changeCents,
      change: row.changeCents !== null ? centsToReais(row.changeCents) : null,
      paidAt: row.paidAt.toISOString(),
    });
    paymentsBySale.set(row.saleId, list);
  }

  const discountsBySale = new Map<string, SaleAppliedDiscountDTO[]>();
  for (const d of appliedRows) {
    const list = discountsBySale.get(d.saleId) ?? [];
    list.push({
      id: d.id,
      promotionId: d.promotionId,
      discountSource: d.discountSource,
      description: d.description,
      discountCents: d.discountCents,
      discount: centsToReais(d.discountCents),
      operatorId: d.operatorId,
    });
    discountsBySale.set(d.saleId, list);
  }

  return saleRows.map((sale) => {
    const netTotalCents =
      sale.status === 'cancelled'
        ? 0
        : Math.max(0, sale.totalCents - sale.returnedCents);

    return {
      id: sale.id,
      saleNumber: sale.saleNumber ?? null,
      timestamp: sale.soldAt.toISOString(),
      soldAt: sale.soldAt.toISOString(),
      items: itemsBySale.get(sale.id) ?? [],
      payments: paymentsBySale.get(sale.id) ?? [],
      appliedDiscounts: discountsBySale.get(sale.id) ?? [],
      paymentMethod: sale.paymentMethod,
      subtotalCents: sale.subtotalCents,
      subtotal: centsToReais(sale.subtotalCents),
      discountPercent: Number(sale.discountPercent),
      discountCents: sale.discountCents,
      promotionDiscountCents: sale.promotionDiscountCents,
      promotionDiscount: centsToReais(sale.promotionDiscountCents),
      manualDiscountCents: sale.manualDiscountCents,
      manualDiscount: centsToReais(sale.manualDiscountCents),
      totalCents: sale.totalCents,
      total: centsToReais(sale.totalCents),
      returnedCents: sale.returnedCents,
      returned: centsToReais(sale.returnedCents),
      netTotalCents,
      netTotal: centsToReais(netTotalCents),
      amountReceivedCents: sale.amountReceivedCents,
      amountReceived:
        sale.amountReceivedCents !== null ? centsToReais(sale.amountReceivedCents) : undefined,
      changeCents: sale.changeCents,
      change: sale.changeCents !== null ? centsToReais(sale.changeCents) : undefined,
      cashSessionId: sale.cashSessionId ?? null,
      customerId: sale.customerId ?? null,
      customerName: sale.customerName ?? null,
      operatorId: sale.operatorId ?? null,
      operatorName: sale.operatorName ?? null,
      cancelledAt: sale.cancelledAt ? sale.cancelledAt.toISOString() : null,
      cancelReason: sale.cancelReason ?? null,
      cancelledBy: sale.cancelledBy ?? null,
      downPaymentCents: sale.downPaymentCents ?? 0,
      downPayment: centsToReais(sale.downPaymentCents ?? 0),
      downPaymentMethod: sale.downPaymentMethod ?? null,
      financedCents: sale.financedCents ?? 0,
      financed: centsToReais(sale.financedCents ?? 0),
      creditIntervalDays: sale.creditIntervalDays ?? 30,
      status: sale.status,
    };
  });
}

export async function listSales(
  ctx: DatabaseContext,
  options: { date?: string; search?: string; status?: string; customerId?: string } = {}
): Promise<SaleDTO[]> {
  const conditions = [];
  if (options.date && /^\d{4}-\d{2}-\d{2}$/.test(options.date)) {
    const start = new Date(`${options.date}T00:00:00.000Z`);
    const end = new Date(`${options.date}T23:59:59.999Z`);
    start.setUTCHours(start.getUTCHours() - 14);
    end.setUTCHours(end.getUTCHours() + 14);
    conditions.push(gte(sales.soldAt, start));
    conditions.push(lte(sales.soldAt, end));
  }
  if (options.status && options.status !== 'all') {
    conditions.push(eq(sales.status, options.status));
  }
  if (options.customerId) {
    conditions.push(eq(sales.customerId, options.customerId));
  }

  const rows = await ctx.db
    .select()
    .from(sales)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(sales.soldAt));

  let hydrated = await hydrateSales(ctx, rows);

  if (options.search && options.search.trim().length > 0) {
    const q = options.search.trim().toLowerCase();
    hydrated = hydrated.filter((s) => {
      const numStr = s.saleNumber !== null ? `#${s.saleNumber}` : '';
      return (
        s.id.toLowerCase().includes(q) ||
        numStr.includes(q) ||
        String(s.saleNumber ?? '').includes(q) ||
        (s.customerName ?? '').toLowerCase().includes(q) ||
        s.paymentMethod.toLowerCase().includes(q) ||
        s.items.some((it) => it.name.toLowerCase().includes(q))
      );
    });
  }

  return hydrated;
}

export async function getSaleById(ctx: DatabaseContext, id: string): Promise<SaleDTO> {
  const rows = await ctx.db.select().from(sales).where(eq(sales.id, id)).limit(1);
  if (rows.length === 0) {
    throw new AppError(404, 'SALE_NOT_FOUND', 'Venda não encontrada.');
  }
  const hydrated = await hydrateSales(ctx, rows);
  return hydrated[0];
}

function addMonthsToIsoDate(isoDate: string, monthsToAdd: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1 + monthsToAdd, d);
  return toLocalIsoDate(dt);
}

async function deductBatchFifoInTx(
  tx: DatabaseContext['db'],
  productId: string,
  productName: string,
  qtyToDeduct: number,
  options: {
    saleId: string;
    saleNumber: number;
    now: Date;
    resolvedOperator: OperatorDTO | null;
    allowExpiredBatchOverride?: boolean;
    expiredBatchReason?: string | null;
  }
): Promise<void> {
  const batches = await tx
    .select()
    .from(productBatches)
    .where(and(eq(productBatches.productId, productId), eq(productBatches.active, true)))
    .orderBy(asc(productBatches.expiryDate), asc(productBatches.createdAt));

  const activeWithStock = batches.filter((b) => b.qty > 0);
  if (activeWithStock.length === 0) return;

  const todayIso = toLocalIsoDate(options.now);
  const validBatches = activeWithStock.filter((b) => b.expiryDate >= todayIso);
  const expiredBatches = activeWithStock.filter((b) => b.expiryDate < todayIso);
  const validSum = validBatches.reduce((acc, b) => acc + b.qty, 0);

  let batchesToUse = validBatches;
  let usedExpiredBatch = false;

  if (validSum < qtyToDeduct && expiredBatches.length > 0) {
    if (!options.allowExpiredBatchOverride) {
      throw new AppError(
        409,
        'EXPIRED_BATCH_SALE',
        `O produto "${productName}" possui lote(s) vencido(s) que seriam consumidos na venda. Solicite autorização de lote vencido.`
      );
    }
    if (!options.resolvedOperator) {
      throw new AppError(
        403,
        'PERMISSION_DENIED',
        'É necessário um operador autorizado para liberar a venda de lote vencido.'
      );
    }
    if (!options.resolvedOperator.canSellExpiredBatch) {
      await recordAuditLog(tx, {
        module: 'batches',
        action: 'expired_batch_sale_denied',
        entityType: 'product',
        entityId: productId,
        operatorId: options.resolvedOperator.id,
        operatorName: options.resolvedOperator.name,
        summary: `Tentativa negada de venda de lote vencido para "${productName}"`,
        reason: options.expiredBatchReason ?? null,
        outcome: 'denied',
      });
      throw new AppError(
        403,
        'PERMISSION_DENIED',
        `Operador "${options.resolvedOperator.name}" não tem permissão para vender lote vencido.`
      );
    }
    if (!options.expiredBatchReason || options.expiredBatchReason.trim().length < 3) {
      throw new AppError(
        400,
        'EXPIRED_BATCH_REASON_REQUIRED',
        'Informe uma justificativa (mínimo 3 caracteres) para autorizar a venda de lote vencido.'
      );
    }
    batchesToUse = [...validBatches, ...expiredBatches];
    usedExpiredBatch = true;
  }

  let remaining = qtyToDeduct;
  const expiredBatchNumbers: string[] = [];

  for (const batch of batchesToUse) {
    if (remaining <= 0) break;
    if (batch.qty <= 0) continue;
    const take = Math.min(batch.qty, remaining);
    const previousQty = batch.qty;
    const newQty = previousQty - take;
    const isBatchExpired = batch.expiryDate < todayIso;
    if (isBatchExpired) {
      expiredBatchNumbers.push(`${batch.batchNumber} (${take} un)`);
    }

    await tx
      .update(productBatches)
      .set({
        qty: newQty,
        updatedAt: options.now,
      })
      .where(eq(productBatches.id, batch.id));

    await tx.insert(batchMovements).values({
      id: makeId('bmov'),
      batchId: batch.id,
      productId,
      movementType: 'sale',
      qtyDelta: -take,
      previousQty,
      newQty,
      referenceType: 'sale',
      referenceId: options.saleId,
      operatorId: options.resolvedOperator?.id ?? null,
      operatorName: options.resolvedOperator?.name ?? null,
      reason: isBatchExpired ? (options.expiredBatchReason?.trim() ?? null) : null,
      createdAt: options.now,
    });

    remaining -= take;
  }

  if (usedExpiredBatch && expiredBatchNumbers.length > 0 && options.resolvedOperator) {
    await recordAuditLog(tx, {
      module: 'batches',
      action: 'expired_batch_sale_override',
      entityType: 'product',
      entityId: productId,
      operatorId: options.resolvedOperator.id,
      operatorName: options.resolvedOperator.name,
      summary: `Venda #${options.saleNumber} autorizada com lote(s) vencido(s) de "${productName}": ${expiredBatchNumbers.join(', ')}`,
      reason: options.expiredBatchReason?.trim() ?? null,
      details: {
        saleId: options.saleId,
        saleNumber: options.saleNumber,
        batches: expiredBatchNumbers,
      },
    });
  }
}

export interface CreateSaleInput {
  id?: string;
  items: { productId: string; qty: number }[];
  discountPercent: number;
  manualDiscountReason?: string | null;
  paymentMethod:
    | 'Dinheiro'
    | 'Pix'
    | 'Cartão Débito'
    | 'Cartão Crédito'
    | 'Crediário'
    | 'Crédito Cliente';
  amountReceivedCents?: number | null;
  payments?: {
    method: 'Dinheiro' | 'Pix' | 'Cartão Débito' | 'Cartão Crédito' | 'Crédito Cliente';
    amountCents: number;
    amountReceivedCents?: number | null;
  }[];
  downPaymentCents?: number;
  downPaymentMethod?:
    | 'Dinheiro'
    | 'Pix'
    | 'Cartão Débito'
    | 'Cartão Crédito'
    | 'Crédito Cliente'
    | null;
  creditIntervalDays?: number;
  creditInstallments?: { dueDate: string; amountCents: number }[];
  idempotencyKey?: string | null;
  customerId?: string | null;
  operatorId?: string | null;
  applyPromotions?: boolean;
  creditInstallmentsCount?: number;
  creditFirstDueDate?: string | null;
  allowCreditLimitOverride?: boolean;
  creditOverrideReason?: string | null;
  allowExpiredBatchOverride?: boolean;
  expiredBatchReason?: string | null;
  /** Internal flag for exchange sales settled partially/fully by return credit */
  exchangeCreditAppliedCents?: number;
}

export async function createSaleInTx(
  tx: DatabaseContext['db'],
  input: CreateSaleInput
): Promise<string> {
  const now = new Date();
  const todayIso = toLocalIsoDate(now);
  const saleId = input.id ?? makeId('venda');

  const resolvedOperator = await resolveOperatorWithPermission(tx, input.operatorId);
  if (resolvedOperator && !resolvedOperator.canSell) {
    await recordAuditLog(tx, {
      module: 'rbac',
      action: 'permission_denied',
      entityType: 'sale',
      entityId: saleId,
      operatorId: resolvedOperator.id,
      operatorName: resolvedOperator.name,
      summary: `Operador "${resolvedOperator.name}" sem permissão para vender`,
      outcome: 'denied',
    });
    throw new AppError(
      403,
      'PERMISSION_DENIED',
      `Operador "${resolvedOperator.name}" não tem permissão para realizar vendas.`
    );
  }

  const discountPercentRounded = Math.round(input.discountPercent * 100) / 100;

  if (
    resolvedOperator &&
    discountPercentRounded > 0 &&
    !resolvedOperator.canOverrideDiscount &&
    discountPercentRounded > resolvedOperator.maxDiscountPercent
  ) {
    throw new AppError(
      403,
      'DISCOUNT_LIMIT_EXCEEDED',
      `Operador "${resolvedOperator.name}" só pode aplicar até ${resolvedOperator.maxDiscountPercent}% de desconto.`
    );
  }

  let resolvedCustomer: typeof customers.$inferSelect | null = null;
  if (input.customerId) {
    const custRows = await tx
      .select()
      .from(customers)
      .where(eq(customers.id, input.customerId))
      .limit(1);
    if (custRows.length === 0) {
      throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Cliente informado não encontrado.');
    }
    if (!custRows[0].active) {
      throw new AppError(400, 'CUSTOMER_INACTIVE', `Cliente "${custRows[0].name}" está inativo.`);
    }
    resolvedCustomer = custRows[0];
  }

  const usesStoreCreditInSplits =
    input.payments?.some((p) => p.method === 'Crédito Cliente') ?? false;
  const usesStoreCreditInDownPayment =
    input.paymentMethod === 'Crediário' &&
    (input.downPaymentCents ?? 0) > 0 &&
    input.downPaymentMethod === 'Crédito Cliente';

  if (input.paymentMethod === 'Crediário' && !resolvedCustomer) {
    throw new AppError(
      400,
      'CUSTOMER_REQUIRED_FOR_CREDIT',
      'Selecione um cliente cadastrado para registrar venda no Crediário.'
    );
  }
  if (
    (input.paymentMethod === 'Crédito Cliente' ||
      usesStoreCreditInSplits ||
      usesStoreCreditInDownPayment) &&
    !resolvedCustomer
  ) {
    throw new AppError(
      400,
      'CUSTOMER_REQUIRED_FOR_STORE_CREDIT',
      'Selecione um cliente cadastrado para utilizar Crédito em Loja.'
    );
  }

  // Merge duplicate productIds cleanly
  const mergedItemsMap = new Map<string, number>();
  for (const item of input.items) {
    mergedItemsMap.set(item.productId, (mergedItemsMap.get(item.productId) ?? 0) + item.qty);
  }
  const mergedItems = Array.from(mergedItemsMap.entries()).map(([productId, qty]) => ({
    productId,
    qty,
  }));

  const [openSessionRows, allCats, maxNumRes] = await Promise.all([
    tx
      .select({ id: cashSessions.id })
      .from(cashSessions)
      .where(eq(cashSessions.status, 'open'))
      .limit(1),
    tx.select().from(categories),
    tx.execute(sql`SELECT COALESCE(MAX(sale_number), 0)::int AS max_num FROM sales`),
  ]);

  const activeCashSessionId = openSessionRows[0]?.id ?? null;
  const catNameMap = new Map(allCats.map((c) => [c.id, c.name]));
  const nextSaleNumber =
    Number((maxNumRes.rows[0] as { max_num?: number } | undefined)?.max_num ?? 0) + 1;

  const preparedItems: {
    id: string;
    productId: string;
    productName: string;
    categoryName: string;
    qty: number;
    unitPriceCents: number;
    unitCostCents: number | null;
    lineTotalCents: number;
    isKit: boolean;
    kitSnapshots: {
      id: string;
      saleItemId: string;
      kitProductId: string;
      componentProductId: string;
      componentName: string;
      qtyPerKit: number;
      totalQty: number;
      unitCostCents: number | null;
    }[];
  }[] = [];

  for (const item of mergedItems) {
    const prodRows = await tx
      .select()
      .from(products)
      .where(eq(products.id, item.productId))
      .limit(1);

    if (prodRows.length === 0) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', `Produto "${item.productId}" não encontrado.`);
    }

    const product = prodRows[0];
    if (!product.active) {
      throw new AppError(400, 'PRODUCT_INACTIVE', `Produto "${product.name}" está inativo.`);
    }

    const saleItemId = makeId('item');
    const categoryName = product.categoryId
      ? (catNameMap.get(product.categoryId) ?? 'Geral')
      : 'Geral';

    if (product.isKit) {
      if (
        (product.comboValidFrom && todayIso < product.comboValidFrom) ||
        (product.comboValidTo && todayIso > product.comboValidTo)
      ) {
        throw new AppError(
          409,
          'COMBO_EXPIRED',
          `O combo "${product.name}" está fora do período de validade.`
        );
      }

      const kitComps = await tx
        .select()
        .from(productKitItems)
        .where(eq(productKitItems.kitProductId, product.id));

      if (kitComps.length === 0) {
        throw new AppError(
          400,
          'EMPTY_KIT',
          `Kit "${product.name}" não possui componentes configurados.`
        );
      }

      let kitComputedCost = 0;
      let allComponentsCosted = true;
      const kitSnapshots: {
        id: string;
        saleItemId: string;
        kitProductId: string;
        componentProductId: string;
        componentName: string;
        qtyPerKit: number;
        totalQty: number;
        unitCostCents: number | null;
      }[] = [];

      for (const kc of kitComps) {
        const compRows = await tx
          .select()
          .from(products)
          .where(eq(products.id, kc.componentProductId))
          .limit(1);
        if (compRows.length === 0) {
          throw new AppError(
            404,
            'KIT_COMPONENT_NOT_FOUND',
            `Componente do kit "${product.name}" não encontrado.`
          );
        }
        const comp = compRows[0];
        if (!comp.active) {
          throw new AppError(
            400,
            'KIT_COMPONENT_INACTIVE',
            `Componente "${comp.name}" do kit "${product.name}" está inativo.`
          );
        }

        const totalCompQty = kc.qty * item.qty;
        if (comp.stock < totalCompQty) {
          throw new AppError(
            409,
            'INSUFFICIENT_STOCK',
            `Estoque insuficiente do componente "${comp.name}" para o kit "${product.name}". Disponível: ${comp.stock}, necessário: ${totalCompQty}.`
          );
        }

        const updatedCompRows = await tx
          .update(products)
          .set({
            stock: sql`${products.stock} - ${totalCompQty}`,
            updatedAt: now,
          })
          .where(and(eq(products.id, comp.id), gte(products.stock, totalCompQty)))
          .returning({ newStock: products.stock });

        if (updatedCompRows.length === 0) {
          throw new AppError(
            409,
            'INSUFFICIENT_STOCK',
            `Estoque insuficiente do componente "${comp.name}" para o kit "${product.name}".`
          );
        }

        const newStock = updatedCompRows[0].newStock;
        const previousStock = newStock + totalCompQty;

        await tx.insert(stockMovements).values({
          id: makeId('mov'),
          productId: comp.id,
          movementType: 'sale',
          qtyDelta: -totalCompQty,
          previousStock,
          newStock,
          referenceType: 'sale',
          referenceId: saleId,
          note: `Venda #${nextSaleNumber} (Kit: ${product.name})`,
          createdAt: now,
        });

        if (comp.trackBatches) {
          await deductBatchFifoInTx(tx, comp.id, comp.name, totalCompQty, {
            saleId,
            saleNumber: nextSaleNumber,
            now,
            resolvedOperator,
            allowExpiredBatchOverride: input.allowExpiredBatchOverride,
            expiredBatchReason: input.expiredBatchReason,
          });
        }

        if (comp.costPriceCents === null) allComponentsCosted = false;
        else kitComputedCost += comp.costPriceCents * kc.qty;

        kitSnapshots.push({
          id: makeId('skc'),
          saleItemId,
          kitProductId: product.id,
          componentProductId: comp.id,
          componentName: comp.name,
          qtyPerKit: kc.qty,
          totalQty: totalCompQty,
          unitCostCents: comp.costPriceCents ?? null,
        });
      }

      const lineTotalCents = product.salePriceCents * item.qty;
      preparedItems.push({
        id: saleItemId,
        productId: product.id,
        productName: product.name,
        categoryName,
        qty: item.qty,
        unitPriceCents: product.salePriceCents,
        unitCostCents:
          product.costPriceCents !== null
            ? product.costPriceCents
            : allComponentsCosted
              ? kitComputedCost
              : null,
        lineTotalCents,
        isKit: true,
        kitSnapshots,
      });
    } else {
      if (product.stock < item.qty) {
        throw new AppError(
          409,
          'INSUFFICIENT_STOCK',
          `Estoque insuficiente para "${product.name}". Disponível: ${product.stock}, solicitado: ${item.qty}.`
        );
      }

      const updatedStockRows = await tx
        .update(products)
        .set({
          stock: sql`${products.stock} - ${item.qty}`,
          updatedAt: now,
        })
        .where(and(eq(products.id, product.id), gte(products.stock, item.qty)))
        .returning({ newStock: products.stock });

      if (updatedStockRows.length === 0) {
        throw new AppError(
          409,
          'INSUFFICIENT_STOCK',
          `Estoque insuficiente para "${product.name}".`
        );
      }

      const newStock = updatedStockRows[0].newStock;
      const previousStock = newStock + item.qty;
      const lineTotalCents = product.salePriceCents * item.qty;

      await tx.insert(stockMovements).values({
        id: makeId('mov'),
        productId: product.id,
        movementType: 'sale',
        qtyDelta: -item.qty,
        previousStock,
        newStock,
        referenceType: 'sale',
        referenceId: saleId,
        note: `Venda ${saleId}`,
        createdAt: now,
      });

      if (product.trackBatches) {
        await deductBatchFifoInTx(tx, product.id, product.name, item.qty, {
          saleId,
          saleNumber: nextSaleNumber,
          now,
          resolvedOperator,
          allowExpiredBatchOverride: input.allowExpiredBatchOverride,
          expiredBatchReason: input.expiredBatchReason,
        });
      }

      preparedItems.push({
        id: saleItemId,
        productId: product.id,
        productName: product.name,
        categoryName,
        qty: item.qty,
        unitPriceCents: product.salePriceCents,
        unitCostCents: product.costPriceCents ?? null,
        lineTotalCents,
        isKit: false,
        kitSnapshots: [],
      });
    }
  }

  // Evaluate promotions and manual discount cleanly
  const evalResult = await evaluateCartPromotionsInTx(tx, {
    items: preparedItems.map((p) => ({
      productId: p.productId,
      productName: p.productName,
      categoryName: p.categoryName,
      qty: p.qty,
      unitPriceCents: p.unitPriceCents,
    })),
    manualDiscountPercent: discountPercentRounded,
    customerId: resolvedCustomer?.id ?? null,
    applyPromotions: input.applyPromotions !== false,
    now,
  });

  const subtotalCents = evalResult.subtotalCents;
  const promotionDiscountCents = evalResult.promotionDiscountCents;
  const manualDiscountCents = evalResult.manualDiscountCents;
  const discountCents = evalResult.totalDiscountCents;
  const totalCents = evalResult.totalCents;

  const evalByProduct = new Map(evalResult.items.map((e) => [e.productId, e]));

  const exchangeCreditCents = Math.min(totalCents, input.exchangeCreditAppliedCents ?? 0);
  const netPayableCents = Math.max(0, totalCents - exchangeCreditCents);

  let amountReceivedCents: number | null = null;
  let changeCents: number | null = null;
  let salePaymentMethod: string = input.paymentMethod;
  let downPaymentCents = 0;
  let downPaymentMethod: string | null = null;
  let financedCents = 0;
  const creditIntervalDays = input.creditIntervalDays ?? 30;
  const paymentRowsToInsert: {
    id: string;
    saleId: string;
    method: string;
    amountCents: number;
    amountReceivedCents: number | null;
    changeCents: number | null;
    paidAt: Date;
  }[] = [];

  if (input.payments && input.payments.length > 0) {
    const splitTotal = input.payments.reduce((acc, p) => acc + p.amountCents, 0);
    if (splitTotal !== netPayableCents) {
      throw new AppError(
        400,
        'INVALID_PAYMENT_SPLIT',
        `A soma dos pagamentos divididos (R$ ${centsToReais(splitTotal).toFixed(2)}) deve ser igual ao total líquido (R$ ${centsToReais(netPayableCents).toFixed(2)}).`
      );
    }

    let totalCashReceived = 0;
    let totalCashChange = 0;
    let hasCashSplit = false;
    let totalStoreCredit = 0;

    for (const split of input.payments) {
      let lineReceived: number | null = null;
      let lineChange: number | null = null;

      if (split.method === 'Dinheiro') {
        hasCashSplit = true;
        const rec = split.amountReceivedCents ?? split.amountCents;
        if (rec < split.amountCents) {
          throw new AppError(
            400,
            'INSUFFICIENT_PAYMENT',
            'Valor recebido em dinheiro na divisão de pagamento é menor que a parcela.'
          );
        }
        lineReceived = rec;
        lineChange = rec - split.amountCents;
        totalCashReceived += rec;
        totalCashChange += lineChange;
      } else if (split.method === 'Crédito Cliente') {
        totalStoreCredit += split.amountCents;
      }

      paymentRowsToInsert.push({
        id: makeId('pay'),
        saleId,
        method: split.method,
        amountCents: split.amountCents,
        amountReceivedCents: lineReceived,
        changeCents: lineChange,
        paidAt: now,
      });
    }

    if (totalStoreCredit > 0 && resolvedCustomer) {
      await adjustCustomerStoreCreditInTx(tx, {
        customerId: resolvedCustomer.id,
        entryType: 'debit',
        amountCents: totalStoreCredit,
        referenceType: 'sale',
        referenceId: saleId,
        note: `Pagamento da venda #${nextSaleNumber}`,
      });
    }

    salePaymentMethod =
      input.payments.length > 1 ? 'Misto' : input.payments[0].method;
    if (hasCashSplit) {
      amountReceivedCents = totalCashReceived;
      changeCents = totalCashChange;
    }
  } else if (input.paymentMethod === 'Crediário' && resolvedCustomer) {
    const rawDown = Math.max(0, input.downPaymentCents ?? 0);
    if (rawDown > netPayableCents) {
      throw new AppError(
        400,
        'INVALID_DOWN_PAYMENT',
        'Valor de entrada do Crediário não pode ser maior que o total da venda.'
      );
    }

    downPaymentCents = rawDown;
    financedCents = Math.max(0, netPayableCents - downPaymentCents);

    if (downPaymentCents > 0) {
      downPaymentMethod = input.downPaymentMethod ?? 'Dinheiro';
      let downReceived: number | null = null;
      let downChange: number | null = null;

      if (downPaymentMethod === 'Dinheiro') {
        const rec = input.amountReceivedCents ?? downPaymentCents;
        if (rec < downPaymentCents) {
          throw new AppError(
            400,
            'INSUFFICIENT_PAYMENT',
            'Valor recebido para a entrada em dinheiro é menor que o valor da entrada.'
          );
        }
        downReceived = rec;
        downChange = rec - downPaymentCents;
        amountReceivedCents = rec;
        changeCents = downChange;
      } else if (downPaymentMethod === 'Crédito Cliente') {
        await adjustCustomerStoreCreditInTx(tx, {
          customerId: resolvedCustomer.id,
          entryType: 'debit',
          amountCents: downPaymentCents,
          referenceType: 'sale',
          referenceId: saleId,
          note: `Entrada da venda #${nextSaleNumber}`,
        });
      }

      paymentRowsToInsert.push({
        id: makeId('pay'),
        saleId,
        method: downPaymentMethod,
        amountCents: downPaymentCents,
        amountReceivedCents: downReceived,
        changeCents: downChange,
        paidAt: now,
      });
    }

    if (financedCents > 0) {
      const existingOpenRows = await tx
        .select()
        .from(customerReceivables)
        .where(eq(customerReceivables.customerId, resolvedCustomer.id));
      const currentDebtCents = existingOpenRows
        .filter(
          (r) =>
            r.status !== 'paid' &&
            r.status !== 'cancelled' &&
            r.status !== 'renegotiated'
        )
        .reduce(
          (acc, r) => acc + Math.max(0, r.originalAmountCents - r.paidAmountCents),
          0
        );

      if (currentDebtCents + financedCents > resolvedCustomer.creditLimitCents) {
        if (input.allowCreditLimitOverride) {
          if (!resolvedOperator) {
            throw new AppError(
              403,
              'PERMISSION_DENIED',
              'É necessário um operador autorizado para liberar venda acima do limite de crédito.'
            );
          }
          if (!resolvedOperator.canAuthorizeCredit) {
            await recordAuditLog(tx, {
              module: 'crediario',
              action: 'credit_limit_override_denied',
              entityType: 'customer',
              entityId: resolvedCustomer.id,
              operatorId: resolvedOperator.id,
              operatorName: resolvedOperator.name,
              summary: `Tentativa negada de liberar limite de crédito para "${resolvedCustomer.name}"`,
              reason: input.creditOverrideReason ?? null,
              outcome: 'denied',
            });
            throw new AppError(
              403,
              'PERMISSION_DENIED',
              `Operador "${resolvedOperator.name}" não tem permissão para autorizar venda acima do limite de crédito.`
            );
          }
          if (!input.creditOverrideReason || input.creditOverrideReason.trim().length < 3) {
            throw new AppError(
              400,
              'REASON_REQUIRED',
              'Informe o motivo (mínimo 3 caracteres) para autorizar venda acima do limite de crédito.'
            );
          }
          await recordAuditLog(tx, {
            module: 'crediario',
            action: 'credit_limit_override',
            entityType: 'customer',
            entityId: resolvedCustomer.id,
            operatorId: resolvedOperator.id,
            operatorName: resolvedOperator.name,
            summary: `Venda #${nextSaleNumber} autorizada acima do limite de crédito para "${resolvedCustomer.name}"`,
            reason: input.creditOverrideReason.trim(),
            previousValues: {
              creditLimitCents: resolvedCustomer.creditLimitCents,
              currentDebtCents,
            },
            newValues: {
              financedCents,
              projectedDebtCents: currentDebtCents + financedCents,
            },
          });
        } else {
          throw new AppError(
            409,
            'CREDIT_LIMIT_EXCEEDED',
            `Limite de crédito do cliente "${resolvedCustomer.name}" (R$ ${centsToReais(resolvedCustomer.creditLimitCents).toFixed(2)}) seria excedido.`
          );
        }
      }

      paymentRowsToInsert.push({
        id: makeId('pay'),
        saleId,
        method: 'Crediário',
        amountCents: financedCents,
        amountReceivedCents: null,
        changeCents: null,
        paidAt: now,
      });
    } else if (downPaymentCents === 0 && exchangeCreditCents === 0) {
      paymentRowsToInsert.push({
        id: makeId('pay'),
        saleId,
        method: 'Crediário',
        amountCents: 0,
        amountReceivedCents: null,
        changeCents: null,
        paidAt: now,
      });
    }
  } else {
    if (input.paymentMethod === 'Dinheiro') {
      const received = input.amountReceivedCents ?? netPayableCents;
      if (received < netPayableCents) {
        throw new AppError(
          400,
          'INSUFFICIENT_PAYMENT',
          'Valor recebido em dinheiro é menor que o total da venda.'
        );
      }
      amountReceivedCents = received;
      changeCents = received - netPayableCents;
    }

    if (input.paymentMethod === 'Crédito Cliente' && resolvedCustomer && netPayableCents > 0) {
      await adjustCustomerStoreCreditInTx(tx, {
        customerId: resolvedCustomer.id,
        entryType: 'debit',
        amountCents: netPayableCents,
        referenceType: 'sale',
        referenceId: saleId,
        note: `Pagamento da venda #${nextSaleNumber}`,
      });
    }

    if (netPayableCents > 0 || exchangeCreditCents === 0) {
      paymentRowsToInsert.push({
        id: makeId('pay'),
        saleId,
        method: input.paymentMethod,
        amountCents: netPayableCents,
        amountReceivedCents,
        changeCents,
        paidAt: now,
      });
    }
  }

  await tx.insert(sales).values({
    id: saleId,
    saleNumber: nextSaleNumber,
    soldAt: now,
    subtotalCents,
    discountPercent: evalResult.manualDiscountPercent.toFixed(2),
    discountCents,
    promotionDiscountCents,
    manualDiscountCents,
    appliedPromotionsJson: evalResult.appliedPromotions,
    totalCents,
    paymentMethod: salePaymentMethod,
    amountReceivedCents,
    changeCents,
    status: 'completed',
    cashSessionId: activeCashSessionId,
    customerId: resolvedCustomer?.id ?? null,
    customerName: resolvedCustomer?.name ?? null,
    operatorId: resolvedOperator?.id ?? null,
    operatorName: resolvedOperator?.name ?? null,
    returnedCents: 0,
    downPaymentCents,
    downPaymentMethod,
    financedCents,
    creditIntervalDays,
    idempotencyKey: input.idempotencyKey ?? null,
    createdAt: now,
  });

  await tx.insert(saleItems).values(
    preparedItems.map((item) => ({
      id: item.id,
      saleId,
      productId: item.productId,
      productName: item.productName,
      qty: item.qty,
      unitPriceCents: item.unitPriceCents,
      unitCostCents: item.unitCostCents,
      lineTotalCents: item.lineTotalCents,
      returnedQty: 0,
      promotionDiscountCents:
        evalByProduct.get(item.productId)?.promotionDiscountCents ?? 0,
      isKit: item.isKit,
    }))
  );

  const allKitSnapshots = preparedItems.flatMap((i) => i.kitSnapshots);
  if (allKitSnapshots.length > 0) {
    await tx.insert(saleItemKitComponents).values(allKitSnapshots);
  }

  if (exchangeCreditCents > 0) {
    await tx.insert(payments).values({
      id: makeId('pay'),
      saleId,
      method: 'Troca',
      amountCents: exchangeCreditCents,
      amountReceivedCents: null,
      changeCents: null,
      paidAt: now,
    });
  }

  if (paymentRowsToInsert.length > 0) {
    await tx.insert(payments).values(paymentRowsToInsert);
  }

  // Record applied promotions and increment usage counts
  const appliedDiscountRows: {
    id: string;
    saleId: string;
    promotionId: string | null;
    discountSource: string;
    description: string;
    discountCents: number;
    operatorId: string | null;
    createdAt: Date;
  }[] = [];

  const incrementedPromoIds = new Set<string>();
  for (const app of evalResult.appliedPromotions) {
    appliedDiscountRows.push({
      id: makeId('sdisc'),
      saleId,
      promotionId: app.promotionId,
      discountSource: 'promotion',
      description: app.description,
      discountCents: app.discountCents,
      operatorId: resolvedOperator?.id ?? null,
      createdAt: now,
    });
    if (!incrementedPromoIds.has(app.promotionId)) {
      incrementedPromoIds.add(app.promotionId);
      await tx
        .update(promotions)
        .set({
          usageCount: sql`${promotions.usageCount} + 1`,
          updatedAt: now,
        })
        .where(eq(promotions.id, app.promotionId));
    }
  }

  if (manualDiscountCents > 0) {
    appliedDiscountRows.push({
      id: makeId('sdisc'),
      saleId,
      promotionId: null,
      discountSource: 'manual',
      description: input.manualDiscountReason?.trim()
        ? `Desconto manual (${evalResult.manualDiscountPercent}%): ${input.manualDiscountReason.trim()}`
        : `Desconto manual (${evalResult.manualDiscountPercent}%)`,
      discountCents: manualDiscountCents,
      operatorId: resolvedOperator?.id ?? null,
      createdAt: now,
    });
  }

  if (appliedDiscountRows.length > 0) {
    await tx.insert(saleAppliedDiscounts).values(appliedDiscountRows);
  }

  // Create Crediário installments for financed balance
  if (input.paymentMethod === 'Crediário' && resolvedCustomer && financedCents > 0) {
    let installmentRows: {
      id: string;
      saleId: string;
      customerId: string;
      installmentNumber: number;
      totalInstallments: number;
      description: string;
      dueDate: string;
      originalAmountCents: number;
      paidAmountCents: number;
      status: string;
      paidAt: null;
      notes: string | null;
      createdAt: Date;
      updatedAt: Date;
    }[];

    if (input.creditInstallments && input.creditInstallments.length > 0) {
      const customSum = input.creditInstallments.reduce((acc, p) => acc + p.amountCents, 0);
      if (customSum !== financedCents) {
        throw new AppError(
          400,
          'INVALID_INSTALLMENT_TOTAL',
          `A soma das parcelas do Crediário (R$ ${centsToReais(customSum).toFixed(2)}) deve ser igual ao valor financiado (R$ ${centsToReais(financedCents).toFixed(2)}).`
        );
      }
      const totalInst = input.creditInstallments.length;
      installmentRows = input.creditInstallments.map((plan, idx) => ({
        id: makeId('rec'),
        saleId,
        customerId: resolvedCustomer!.id,
        installmentNumber: idx + 1,
        totalInstallments: totalInst,
        description: `Venda #${nextSaleNumber} (${idx + 1}/${totalInst})`,
        dueDate: plan.dueDate,
        originalAmountCents: plan.amountCents,
        paidAmountCents: 0,
        status: 'pending',
        paidAt: null,
        notes: downPaymentCents > 0 ? `Entrada: R$ ${centsToReais(downPaymentCents).toFixed(2)}` : null,
        createdAt: now,
        updatedAt: now,
      }));
    } else {
      const count = Math.max(1, input.creditInstallmentsCount ?? 1);
      const baseDue =
        input.creditFirstDueDate ??
        (creditIntervalDays === 30
          ? addMonthsToIsoDate(todayIso, 1)
          : addDaysToIsoDate(todayIso, creditIntervalDays));
      const baseAmount = Math.floor(financedCents / count);
      const remainder = financedCents - baseAmount * count;

      installmentRows = Array.from({ length: count }, (_, idx) => {
        const amountCents = baseAmount + (idx === 0 ? remainder : 0);
        const dueDate =
          creditIntervalDays === 30
            ? addMonthsToIsoDate(baseDue, idx)
            : addDaysToIsoDate(baseDue, idx * creditIntervalDays);
        return {
          id: makeId('rec'),
          saleId,
          customerId: resolvedCustomer!.id,
          installmentNumber: idx + 1,
          totalInstallments: count,
          description: `Venda #${nextSaleNumber} (${idx + 1}/${count})`,
          dueDate,
          originalAmountCents: amountCents,
          paidAmountCents: 0,
          status: 'pending',
          paidAt: null,
          notes: downPaymentCents > 0 ? `Entrada: R$ ${centsToReais(downPaymentCents).toFixed(2)}` : null,
          createdAt: now,
          updatedAt: now,
        };
      });
    }

    await tx.insert(customerReceivables).values(installmentRows);
  }

  // Record seller commission if applicable
  await calculateAndRecordSaleCommissionInTx(tx, {
    saleId,
    operatorId: resolvedOperator?.id ?? null,
    operatorName: resolvedOperator?.name ?? null,
    subtotalCents,
    totalCents,
    items: preparedItems.map((i) => ({
      productId: i.productId,
      categoryName: i.categoryName,
      lineTotalCents: i.lineTotalCents,
    })),
  });

  await recordAuditLog(tx, {
    module: 'sales',
    action: 'sale_created',
    entityType: 'sale',
    entityId: saleId,
    operatorId: resolvedOperator?.id ?? null,
    operatorName: resolvedOperator?.name ?? 'Operador Principal',
    summary: `Venda #${nextSaleNumber} concluída (${salePaymentMethod}) — R$ ${centsToReais(totalCents).toFixed(2)}`,
    reason: input.manualDiscountReason?.trim() ?? null,
    details: {
      saleNumber: nextSaleNumber,
      totalCents,
      downPaymentCents,
      financedCents,
      promotionDiscountCents,
      manualDiscountCents,
      customerId: resolvedCustomer?.id ?? null,
      paymentMethod: salePaymentMethod,
    },
  });

  return saleId;
}

export async function createSale(
  ctx: DatabaseContext,
  input: CreateSaleInput
): Promise<{ sale: SaleDTO; deduplicated: boolean }> {
  if (input.idempotencyKey) {
    const existing = await ctx.db
      .select()
      .from(sales)
      .where(eq(sales.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing.length > 0) {
      const hydrated = await hydrateSales(ctx, existing);
      return { sale: hydrated[0], deduplicated: true };
    }
  }

  const createdSaleId = await ctx.db.transaction(async (tx) => {
    return createSaleInTx(tx, input);
  });

  const sale = await getSaleById(ctx, createdSaleId);
  return { sale, deduplicated: false };
}
