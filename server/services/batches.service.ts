import { and, asc, desc, eq } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import { batchMovements, productBatches, products, stockMovements, suppliers } from '../db/schema';
import { AppError } from '../utils/errors';
import { centsToReais } from '../utils/money';
import { makeId } from './categories.service';
import { toLocalIsoDate } from './cash.service';
import { recordAuditLog, type OperatorDTO } from './operators.service';
import { getCommercialSettings } from './settings.service';

export type BatchExpiryStatus = 'expired' | 'expiring_soon' | 'valid' | 'empty';

export interface ProductBatchDTO {
  id: string;
  productId: string;
  productName: string;
  productSku: string;
  batchNumber: string;
  qty: number;
  initialQty: number;
  unitCostCents: number | null;
  unitCost: number | null;
  manufactureDate: string | null;
  expiryDate: string;
  daysUntilExpiry: number;
  expiryStatus: BatchExpiryStatus;
  supplierId: string | null;
  supplierName: string | null;
  purchaseId: string | null;
  notes: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BatchMovementDTO {
  id: string;
  batchId: string;
  productId: string;
  movementType: string;
  qtyDelta: number;
  previousQty: number;
  newQty: number;
  referenceType: string | null;
  referenceId: string | null;
  reason: string | null;
  operatorId: string | null;
  operatorName: string | null;
  createdAt: string;
}

export interface BatchesSummaryDTO {
  totalBatches: number;
  activeBatches: number;
  expiredCount: number;
  expiringSoonCount: number;
  alertDays: number;
  totalUnitsInBatches: number;
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86400000);
}

export function resolveBatchExpiryStatus(
  qty: number,
  expiryDate: string,
  todayIso: string,
  alertDays: number
): { expiryStatus: BatchExpiryStatus; daysUntilExpiry: number } {
  const daysUntilExpiry = diffDaysIso(todayIso, expiryDate);
  if (qty <= 0) {
    return { expiryStatus: 'empty', daysUntilExpiry };
  }
  if (daysUntilExpiry < 0) {
    return { expiryStatus: 'expired', daysUntilExpiry };
  }
  if (daysUntilExpiry <= alertDays) {
    return { expiryStatus: 'expiring_soon', daysUntilExpiry };
  }
  return { expiryStatus: 'valid', daysUntilExpiry };
}

export async function listBatches(
  ctx: DatabaseContext,
  options: { productId?: string; status?: 'all' | BatchExpiryStatus } = {}
): Promise<ProductBatchDTO[]> {
  const settings = await getCommercialSettings(ctx);
  const alertDays = settings.expiryAlertDays;
  const todayIso = toLocalIsoDate(new Date());

  const [rows, prodRows, supRows] = await Promise.all([
    ctx.db
      .select()
      .from(productBatches)
      .where(
        options.productId ? eq(productBatches.productId, options.productId) : undefined
      )
      .orderBy(asc(productBatches.expiryDate), asc(productBatches.batchNumber)),
    ctx.db
      .select({ id: products.id, name: products.name, sku: products.sku })
      .from(products),
    ctx.db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers),
  ]);

  const prodMap = new Map(prodRows.map((p) => [p.id, p]));
  const supMap = new Map(supRows.map((s) => [s.id, s.name]));

  let mapped: ProductBatchDTO[] = rows.map((b) => {
    const prod = prodMap.get(b.productId);
    const { expiryStatus, daysUntilExpiry } = resolveBatchExpiryStatus(
      b.qty,
      b.expiryDate,
      todayIso,
      alertDays
    );
    return {
      id: b.id,
      productId: b.productId,
      productName: prod?.name ?? b.productId,
      productSku: prod?.sku ?? '',
      batchNumber: b.batchNumber,
      qty: b.qty,
      initialQty: b.initialQty,
      unitCostCents: b.unitCostCents ?? null,
      unitCost: b.unitCostCents !== null && b.unitCostCents !== undefined ? centsToReais(b.unitCostCents) : null,
      manufactureDate: b.manufactureDate,
      expiryDate: b.expiryDate,
      daysUntilExpiry,
      expiryStatus,
      supplierId: b.supplierId,
      supplierName: b.supplierId ? (supMap.get(b.supplierId) ?? null) : null,
      purchaseId: b.purchaseId,
      notes: b.notes ?? '',
      active: b.active,
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
    };
  });

  if (options.status && options.status !== 'all') {
    mapped = mapped.filter((b) => b.expiryStatus === options.status);
  }

  return mapped;
}

export async function getBatchesSummary(
  ctx: DatabaseContext
): Promise<BatchesSummaryDTO> {
  const settings = await getCommercialSettings(ctx);
  const batches = await listBatches(ctx);

  let activeBatches = 0;
  let expiredCount = 0;
  let expiringSoonCount = 0;
  let totalUnitsInBatches = 0;

  for (const b of batches) {
    if (b.active && b.qty > 0) {
      activeBatches += 1;
      totalUnitsInBatches += b.qty;
      if (b.expiryStatus === 'expired') expiredCount += 1;
      if (b.expiryStatus === 'expiring_soon') expiringSoonCount += 1;
    }
  }

  return {
    totalBatches: batches.length,
    activeBatches,
    expiredCount,
    expiringSoonCount,
    alertDays: settings.expiryAlertDays,
    totalUnitsInBatches,
  };
}

export async function createBatch(
  ctx: DatabaseContext,
  input: {
    productId: string;
    batchNumber: string;
    qty: number;
    unitCostCents?: number | null;
    manufactureDate?: string | null;
    expiryDate: string;
    supplierId?: string | null;
    purchaseId?: string | null;
    notes?: string | null;
  },
  actor?: OperatorDTO | null
): Promise<ProductBatchDTO> {
  const prodRows = await ctx.db
    .select()
    .from(products)
    .where(eq(products.id, input.productId))
    .limit(1);
  if (prodRows.length === 0) {
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Produto não encontrado.');
  }
  if (prodRows[0].isKit) {
    throw new AppError(
      400,
      'KIT_BATCH_NOT_SUPPORTED',
      'Kits/combos não possuem controle de lote próprio.'
    );
  }

  const trimmedBatch = input.batchNumber.trim();
  const dup = await ctx.db
    .select({ id: productBatches.id })
    .from(productBatches)
    .where(
      and(
        eq(productBatches.productId, input.productId),
        eq(productBatches.batchNumber, trimmedBatch)
      )
    )
    .limit(1);

  if (dup.length > 0) {
    throw new AppError(
      409,
      'DUPLICATE_BATCH_NUMBER',
      `Lote "${trimmedBatch}" já está cadastrado para este produto.`
    );
  }

  const now = new Date();
  const id = makeId('lote');

  await ctx.db.transaction(async (tx) => {
    if (!prodRows[0].trackBatches) {
      await tx
        .update(products)
        .set({ trackBatches: true, updatedAt: now })
        .where(eq(products.id, input.productId));
    }

    await tx.insert(productBatches).values({
      id,
      productId: input.productId,
      batchNumber: trimmedBatch,
      qty: input.qty,
      initialQty: input.qty,
      unitCostCents: input.unitCostCents ?? prodRows[0].costPriceCents ?? null,
      manufactureDate: input.manufactureDate ?? null,
      expiryDate: input.expiryDate,
      supplierId: input.supplierId ?? null,
      purchaseId: input.purchaseId ?? null,
      notes: input.notes ?? null,
      active: true,
      createdAt: now,
      updatedAt: now,
    });

    await tx.insert(batchMovements).values({
      id: makeId('bmov'),
      batchId: id,
      productId: input.productId,
      movementType: 'entry',
      qtyDelta: input.qty,
      previousQty: 0,
      newQty: input.qty,
      referenceType: input.purchaseId ? 'purchase' : 'manual',
      referenceId: input.purchaseId ?? null,
      reason: input.notes ?? 'Cadastro inicial de lote',
      operatorId: actor?.id ?? null,
      operatorName: actor?.name ?? null,
      createdAt: now,
    });
  });

  const all = await listBatches(ctx, { productId: input.productId });
  const created = all.find((b) => b.id === id);
  if (!created) {
    throw new AppError(500, 'BATCH_CREATE_FAILED', 'Erro ao localizar lote recém-criado.');
  }
  return created;
}

export async function updateBatch(
  ctx: DatabaseContext,
  id: string,
  input: Partial<{
    qty: number;
    unitCostCents: number | null;
    manufactureDate: string | null;
    expiryDate: string;
    notes: string | null;
    active: boolean;
  }>
): Promise<ProductBatchDTO> {
  const existingRows = await ctx.db
    .select()
    .from(productBatches)
    .where(eq(productBatches.id, id))
    .limit(1);

  if (existingRows.length === 0) {
    throw new AppError(404, 'BATCH_NOT_FOUND', 'Lote não encontrado.');
  }
  const cur = existingRows[0];

  await ctx.db
    .update(productBatches)
    .set({
      qty: input.qty ?? cur.qty,
      unitCostCents:
        input.unitCostCents !== undefined ? input.unitCostCents : cur.unitCostCents,
      manufactureDate:
        input.manufactureDate !== undefined ? input.manufactureDate : cur.manufactureDate,
      expiryDate: input.expiryDate ?? cur.expiryDate,
      notes: input.notes !== undefined ? input.notes : cur.notes,
      active: input.active ?? cur.active,
      updatedAt: new Date(),
    })
    .where(eq(productBatches.id, id));

  const all = await listBatches(ctx, { productId: cur.productId });
  const updated = all.find((b) => b.id === id);
  if (!updated) {
    throw new AppError(404, 'BATCH_NOT_FOUND', 'Lote não encontrado.');
  }
  return updated;
}

export async function listBatchMovements(
  ctx: DatabaseContext,
  batchId: string
): Promise<BatchMovementDTO[]> {
  const existing = await ctx.db
    .select({ id: productBatches.id })
    .from(productBatches)
    .where(eq(productBatches.id, batchId))
    .limit(1);
  if (existing.length === 0) {
    throw new AppError(404, 'BATCH_NOT_FOUND', 'Lote não encontrado.');
  }

  const rows = await ctx.db
    .select()
    .from(batchMovements)
    .where(eq(batchMovements.batchId, batchId))
    .orderBy(desc(batchMovements.createdAt));

  return rows.map((m) => ({
    id: m.id,
    batchId: m.batchId,
    productId: m.productId,
    movementType: m.movementType,
    qtyDelta: m.qtyDelta,
    previousQty: m.previousQty,
    newQty: m.newQty,
    referenceType: m.referenceType,
    referenceId: m.referenceId,
    reason: m.reason,
    operatorId: m.operatorId,
    operatorName: m.operatorName,
    createdAt: m.createdAt.toISOString(),
  }));
}

export async function adjustBatchStock(
  ctx: DatabaseContext,
  batchId: string,
  input: {
    movementType: 'loss' | 'adjustment' | 'expired_writeoff';
    qty: number;
    direction?: 'in' | 'out';
    reason: string;
  },
  actor?: OperatorDTO | null
): Promise<ProductBatchDTO> {
  const now = new Date();
  let targetProductId = '';

  await ctx.db.transaction(async (tx) => {
    const batchRows = await tx
      .select()
      .from(productBatches)
      .where(eq(productBatches.id, batchId))
      .limit(1);

    if (batchRows.length === 0) {
      throw new AppError(404, 'BATCH_NOT_FOUND', 'Lote não encontrado.');
    }

    const batch = batchRows[0];
    targetProductId = batch.productId;
    const delta =
      input.movementType === 'adjustment' && input.direction === 'in'
        ? input.qty
        : -input.qty;

    if (batch.qty + delta < 0) {
      throw new AppError(
        409,
        'INSUFFICIENT_BATCH_STOCK',
        `Quantidade insuficiente no lote "${batch.batchNumber}". Saldo atual: ${batch.qty}.`
      );
    }

    const newBatchQty = batch.qty + delta;
    await tx
      .update(productBatches)
      .set({
        qty: newBatchQty,
        updatedAt: now,
      })
      .where(eq(productBatches.id, batchId));

    await tx.insert(batchMovements).values({
      id: makeId('bmov'),
      batchId,
      productId: batch.productId,
      movementType: input.movementType,
      qtyDelta: delta,
      previousQty: batch.qty,
      newQty: newBatchQty,
      referenceType: 'manual',
      referenceId: batchId,
      reason: input.reason.trim(),
      operatorId: actor?.id ?? null,
      operatorName: actor?.name ?? null,
      createdAt: now,
    });

    const prodRows = await tx
      .select()
      .from(products)
      .where(eq(products.id, batch.productId))
      .limit(1);

    if (prodRows.length > 0) {
      const prod = prodRows[0];
      const nextStock = Math.max(0, prod.stock + delta);
      const stockDelta = nextStock - prod.stock;
      await tx
        .update(products)
        .set({ stock: nextStock, updatedAt: now })
        .where(eq(products.id, prod.id));

      await tx.insert(stockMovements).values({
        id: makeId('mov'),
        productId: prod.id,
        movementType:
          input.movementType === 'adjustment'
            ? delta >= 0
              ? 'adjustment_in'
              : 'adjustment_out'
            : 'loss',
        qtyDelta: stockDelta,
        previousStock: prod.stock,
        newStock: nextStock,
        referenceType: 'product_batch',
        referenceId: batchId,
        note: `Lote ${batch.batchNumber} (${input.movementType}): ${input.reason.trim()}`,
        createdAt: now,
      });
    }

    await recordAuditLog(tx, {
      module: 'batches',
      action: `batch_${input.movementType}`,
      entityType: 'product_batch',
      entityId: batchId,
      operatorId: actor?.id ?? null,
      operatorName: actor?.name ?? null,
      summary: `Movimentação de lote "${batch.batchNumber}" (${delta > 0 ? `+${delta}` : delta}): ${input.reason.trim()}`,
      previousValues: { qty: batch.qty },
      newValues: { qty: newBatchQty },
      reason: input.reason.trim(),
    });
  });

  const all = await listBatches(ctx, { productId: targetProductId });
  const updated = all.find((b) => b.id === batchId);
  if (!updated) {
    throw new AppError(404, 'BATCH_NOT_FOUND', 'Lote não encontrado.');
  }
  return updated;
}
